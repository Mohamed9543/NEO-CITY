import jwt from 'jsonwebtoken';
import request from 'supertest';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';

const mail = vi.hoisted(() => ({ sent: [] }));
vi.mock('../src/services/mailer.js', () => ({ mailerMode: 'outbox', sendMail: async (m) => { await mail.hold; mail.sent.push(m); } }));

const { ACCOUNTS, app, Client, PASSWORD, signIn, start, stop } = await import('./helpers.js');
const { totp } = await import('../src/modules/auth/crypto.js');
const { Session } = await import('../src/modules/auth/auth.models.js');
const { User } = await import('../src/modules/users/user.model.js');

beforeAll(() => start());
afterAll(stop);
beforeEach(() => { mail.sent = []; });
// Mail leaves after the reply, so wait for the nth message of the test.
const linkToken = (n = 1) => vi.waitFor(() => { expect(mail.sent.length).toBeGreaterThanOrEqual(n); return mail.sent[n - 1].text.match(/#token=([\w-]+)/)[1]; });
const from = (ip, body) => request(app).post('/api/v1/auth/login').set('X-Forwarded-For', ip).send(body);
const STRONG = 'correct horse battery 9';

describe('sign-in', () => {
  it('sets HttpOnly, SameSite=Strict cookies and returns no token or hash', async () => {
    const response = await new Client().post('/auth/login', { email: ACCOUNTS.OPERATOR, password: PASSWORD });
    const cookies = response.headers['set-cookie'];
    for (const name of ['nc_at', 'nc_rt']) expect(cookies.find((c) => c.startsWith(name))).toMatch(/HttpOnly.*SameSite=Strict/);
    expect(JSON.stringify(response.body)).not.toMatch(/argon2|eyJ|refresh/i);
  });
  it('answers the same for a wrong password and an unknown account', async () => {
    const [a, b] = await Promise.all([ACCOUNTS.OPERATOR, 'nobody@neocity.test'].map((email) => new Client().post('/auth/login', { email, password: 'wrong' })));
    expect([a.status, a.body.error]).toEqual([b.status, b.body.error]);
    expect(a.status).toBe(401);
  });
  it('rejects query operators in place of strings', async () => {
    const response = await new Client().post('/auth/login', { email: { $gt: '' }, password: { $gt: '' } });
    expect(response.status).toBe(422);
  });
  it('stops guessing after 8 tries, even in parallel, and answers the same for unknown accounts', async () => {
    for (const email of [ACCOUNTS.CITY_ADMIN, 'guessed@neocity.test']) {
      const tries = await Promise.all(Array.from({ length: 30 }, () => from('203.0.113.7', { email, password: 'wrong' })));
      expect(tries.filter((r) => r.status === 401)).toHaveLength(8);
      expect(tries.filter((r) => r.body.error.code === 'TOO_MANY_ATTEMPTS')).toHaveLength(22);
    }
    // Right password, blocked address.
    expect((await from('203.0.113.7', { email: ACCOUNTS.CITY_ADMIN, password: PASSWORD })).status).toBe(429);
    // The owner, elsewhere, is not locked out.
    expect((await from('198.51.100.4', { email: ACCOUNTS.CITY_ADMIN, password: PASSWORD })).status).toBe(200);
  });
  it('caps guesses spread over many addresses, but lets the owner in from a known one', async () => {
    const email = ACCOUNTS.URBAN_ANALYST;
    expect((await from('198.51.100.9', { email, password: PASSWORD })).status).toBe(200);
    const spread = await Promise.all(Array.from({ length: 120 }, (_, i) => from(`203.0.113.${20 + i}`, { email, password: 'wrong' })));
    expect(spread.filter((r) => r.status === 401)).toHaveLength(100);
    expect((await from('203.0.113.250', { email, password: PASSWORD })).status).toBe(429);
    expect((await from('198.51.100.9', { email, password: PASSWORD })).status).toBe(200);
  });
});

describe('sessions', () => {
  it('requires a session, and refuses forged and expired tokens', async () => {
    expect((await new Client().get('/auth/me')).status).toBe(401);
    const user = await signIn('OPERATOR');
    const claims = jwt.decode(user.jar.nc_at);
    for (const token of [jwt.sign(claims, 'x'.repeat(40)), jwt.sign(claims, null, { algorithm: 'none' }), jwt.sign({ ...claims, exp: 1 }, process.env.ACCESS_TOKEN_SECRET)]) {
      const client = new Client();
      client.jar.nc_at = token;
      expect((await client.get('/auth/me')).status).toBe(401);
    }
  });
  it('rotates refresh tokens and ends the session when an old one returns', async () => {
    const user = await signIn('OPERATOR');
    const old = user.jar.nc_rt;
    expect((await user.post('/auth/refresh')).status).toBe(200);
    expect(user.jar.nc_rt).not.toBe(old);
    await Session.updateOne({ _id: old.split('.')[0] }, { rotatedAt: new Date(Date.now() - 60e3) }); // past the two-tab grace period
    const thief = new Client();
    thief.jar.nc_rt = old;
    expect((await thief.post('/auth/refresh')).status).toBe(401);
    expect((await user.get('/auth/me')).status).toBe(401);
  });
  it('needs the CSRF header on writes and refuses foreign origins', async () => {
    const user = await signIn('OPERATOR');
    user.csrf = false;
    expect((await user.patch('/users/me', { name: 'New Name' })).body.error.code).toBe('CSRF_FAILED');
    const foreign = await request(app).post('/api/v1/auth/login').set('Origin', 'https://evil.example').send({ email: 'a@b.co', password: 'x' });
    expect(foreign.body.error.code).toBe('ORIGIN_REJECTED');
  });
  it('lets people revoke their own sessions only', async () => {
    const [mine, other] = await Promise.all([signIn('OPERATOR'), signIn('URBAN_ANALYST')]);
    const [session] = (await other.get('/auth/sessions')).body.data;
    expect((await mine.delete(`/auth/sessions/${session.id}`)).status).toBe(404);
    expect((await other.delete(`/auth/sessions/${session.id}`)).status).toBe(200);
  });
  it('signs out for good', async () => {
    const user = await signIn('OPERATOR');
    const saved = { ...user.jar };
    await user.post('/auth/logout');
    user.jar = saved;
    expect((await user.get('/auth/me')).status).toBe(401);
  });
  it('signs out with the refresh token alone, but not with only a session id', async () => {
    const user = await signIn('OPERATOR');
    const stranger = new Client();
    stranger.jar.nc_rt = `${user.jar.nc_rt.split('.')[0]}.x`;
    await stranger.post('/auth/logout');
    expect((await user.get('/auth/me')).status).toBe(200);
    const lapsed = new Client(); // the access cookie has expired
    lapsed.jar.nc_rt = user.jar.nc_rt;
    await lapsed.post('/auth/logout');
    expect((await user.get('/auth/me')).status).toBe(401);
  });
});

describe('registration and recovery', () => {
  it('creates viewers only, after email verification, without revealing existing accounts', async () => {
    const visitor = new Client();
    const body = { email: 'new@neocity.test', name: 'New Person', password: STRONG, role: 'SUPER_ADMIN' };
    const first = await visitor.post('/auth/register', body);
    const token = await linkToken();
    const again = await visitor.post('/auth/register', body);
    expect([first.status, first.body.data]).toEqual([again.status, again.body.data]);
    expect((await visitor.post('/auth/login', { email: body.email, password: STRONG })).body.error.code).toBe('EMAIL_UNVERIFIED');
    // Signing in sent a fresh link, which replaces the first one.
    expect((await visitor.post('/auth/verify-email', { token })).status).toBe(400);
    expect((await visitor.post('/auth/verify-email', { token: await linkToken(3) })).status).toBe(200);
    const login = await visitor.post('/auth/login', { email: body.email, password: STRONG });
    expect(login.body.data.user.role).toBe('VIEWER');
  });
  it('resets a password once and signs out every session', async () => {
    const user = await signIn('URBAN_ANALYST');
    const visitor = new Client();
    await visitor.post('/auth/forgot-password', { email: ACCOUNTS.URBAN_ANALYST });
    const token = await linkToken();
    expect((await visitor.post('/auth/reset-password', { token, password: 'short' })).status).toBe(422);
    expect((await visitor.post('/auth/reset-password', { token, password: STRONG })).status).toBe(200);
    expect((await visitor.post('/auth/reset-password', { token, password: STRONG })).status).toBe(400);
    expect((await user.get('/auth/me')).status).toBe(401);
    expect((await visitor.post('/auth/login', { email: ACCOUNTS.URBAN_ANALYST, password: STRONG })).status).toBe(200);
    const unknown = await visitor.post('/auth/forgot-password', { email: 'nobody@neocity.test' });
    expect(unknown.status).toBe(202);
  });
});

describe('slow or failing mail', () => {
  it('does not delay or change the reply, which would reveal the account', async () => {
    mail.hold = new Promise((_, reject) => { setTimeout(() => reject(new Error('mail server down')), 1500); });
    mail.hold.catch(() => {});
    const started = performance.now();
    const visitor = new Client();
    const known = [await visitor.post('/auth/forgot-password', { email: ACCOUNTS.OPERATOR }), await visitor.post('/auth/register', { email: ACCOUNTS.OPERATOR, name: 'Some Person', password: STRONG })];
    expect(performance.now() - started).toBeLessThan(1000);
    expect(known.map((r) => r.status)).toEqual([202, 202]);
    await mail.hold.catch(() => {});
    mail.hold = undefined;
  });
});

describe('two-step verification', () => {
  it('is required once enabled, and refuses replayed and spent codes', async () => {
    const user = await signIn('OPERATOR');
    expect((await user.post('/auth/mfa/setup', { password: 'wrong' })).status).toBe(400);
    const { secret } = (await user.post('/auth/mfa/setup', { password: PASSWORD })).body.data;
    const step = Math.floor(Date.now() / 30000);
    const { recoveryCodes } = (await user.post('/auth/mfa/enable', { code: totp(secret, step) })).body.data;
    const login = (code) => new Client().post('/auth/login', { email: ACCOUNTS.OPERATOR, password: PASSWORD, code });
    expect((await login()).body.error.code).toBe('MFA_REQUIRED');
    expect((await login(totp(secret, step))).body.error.code).toBe('MFA_INVALID'); // already used to enable
    expect((await login(totp(secret, step + 1))).status).toBe(200);
    expect((await login(recoveryCodes[0])).status).toBe(200);
    expect((await login(recoveryCodes[0])).status).toBe(401);
    const stored = await User.findOne({ email: ACCOUNTS.OPERATOR }).select('+mfa.secret').lean();
    expect(stored.mfa.secret).not.toContain(secret);
    expect((await user.post('/auth/mfa/disable', { password: PASSWORD })).status).toBe(200);
  });
});

describe('demo account', () => {
  it('can look but not change itself or the city', async () => {
    const demo = await signIn('VIEWER');
    expect((await demo.get('/buildings')).status).toBe(200);
    expect((await demo.patch('/users/me', { name: 'Mine Now' })).status).toBe(403);
    expect((await demo.post('/auth/change-password', { currentPassword: 'x', password: STRONG })).status).toBe(403);
    expect((await demo.patch('/roads/RD-001', { status: 'closed' })).status).toBe(403);
  });
  it('keeps visitors who share it apart', async () => {
    const [a, b] = await Promise.all([signIn('VIEWER'), signIn('VIEWER')]);
    const seen = (await a.get('/auth/sessions')).body.data;
    expect(seen).toHaveLength(1);
    expect(seen[0].current).toBe(true);
    const other = (await b.get('/auth/sessions')).body.data[0].id;
    expect((await a.delete(`/auth/sessions/${other}`)).status).toBe(404);
    expect((await b.get('/auth/me')).status).toBe(200);

    const chat = (await b.post('/ai/chat', { message: 'Hello there' })).body.data;
    expect((await a.get('/ai/conversations')).body.data).toEqual([]);
    expect((await a.get(`/ai/conversations/${chat.id}`)).status).toBe(404);
    expect((await a.delete(`/ai/conversations/${chat.id}`)).status).toBe(404);
    expect((await a.post('/ai/chat', { conversation: chat.id, message: 'And yesterday?' })).status).toBe(404);
    expect((await b.get(`/ai/conversations/${chat.id}`)).status).toBe(200);
  });
});
