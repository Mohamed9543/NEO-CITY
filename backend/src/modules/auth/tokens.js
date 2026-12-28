import { timingSafeEqual } from 'node:crypto';
import jwt from 'jsonwebtoken';
import { env } from '../../config/env.js';
import { unauthorized } from '../../utils/errors.js';
import { User } from '../users/user.model.js';
import { Session } from './auth.models.js';
import { hmac, randomToken, sha256 } from './crypto.js';

const ACCESS_MINUTES = 10;
const REFRESH_DAYS = 14;
const ROTATION_GRACE_MS = 15e3; // two tabs may refresh at the same moment

export function safeEqual(a, b) {
  const x = Buffer.from(String(a));
  const y = Buffer.from(String(b));
  return x.length === y.length && timingSafeEqual(x, y);
}
export const csrfTokenFor = (sessionId) => hmac(env.CSRF_SECRET, String(sessionId));

const cookie = (extra) => ({ httpOnly: true, secure: env.COOKIE_SECURE, sameSite: 'strict', path: '/', ...extra });

function setCookies(res, session, refreshToken) {
  const access = jwt.sign({ sid: String(session._id) }, env.ACCESS_TOKEN_SECRET, {
    subject: String(session.user), expiresIn: `${ACCESS_MINUTES}m`, algorithm: 'HS256', issuer: 'neo-city', audience: 'neo-city-app',
  });
  const refreshAge = session.expiresAt.getTime() - Date.now();
  res.cookie('nc_at', access, cookie({ maxAge: ACCESS_MINUTES * 60e3 }));
  if (refreshToken) res.cookie('nc_rt', refreshToken, cookie({ path: '/api/v1/auth', maxAge: refreshAge }));
  res.cookie('nc_csrf', csrfTokenFor(session._id), cookie({ httpOnly: false, maxAge: refreshAge }));
}

export function clearCookies(res) {
  res.clearCookie('nc_at', cookie());
  res.clearCookie('nc_rt', cookie({ path: '/api/v1/auth' }));
  res.clearCookie('nc_csrf', cookie({ httpOnly: false }));
}

export async function startSession(req, res, user) {
  const secret = randomToken();
  const session = await Session.create({
    user: user._id, refreshHash: sha256(secret),
    userAgent: (req.get('user-agent') ?? '').slice(0, 200), ip: req.ip,
    expiresAt: new Date(Date.now() + (user.isDemo ? 1 : REFRESH_DAYS) * 864e5),
  });
  setCookies(res, session, `${session._id}.${secret}`);
  return session;
}

function readRefreshCookie(req) {
  const [sessionId, secret] = String(req.cookies?.nc_rt ?? '').split('.');
  return secret && /^[0-9a-f]{24}$/.test(sessionId) ? { sessionId, presented: sha256(secret) } : null;
}

export async function rotateSession(req, res) {
  const cookies = readRefreshCookie(req);
  if (!cookies) throw unauthorized();
  const { sessionId, presented } = cookies;
  const next = randomToken();
  // Atomic compare-and-swap: only one caller can spend a refresh token.
  const session = await Session.findOneAndUpdate(
    { _id: sessionId, refreshHash: presented, revokedAt: null, expiresAt: { $gt: new Date() } },
    { refreshHash: sha256(next), previousHash: presented, rotatedAt: new Date(), lastSeenAt: new Date(), ip: req.ip },
    { returnDocument: 'after' },
  );
  if (session) {
    setCookies(res, session, `${session._id}.${next}`);
    return session;
  }
  const existing = await Session.findOne({ _id: sessionId, revokedAt: null, expiresAt: { $gt: new Date() } });
  if (existing?.previousHash === presented) {
    if (Date.now() - existing.rotatedAt.getTime() < ROTATION_GRACE_MS) {
      setCookies(res, existing); // concurrent tab: new access cookie, refresh cookie already rotated
      return existing;
    }
    // A spent token came back: assume theft and end the session.
    await revokeSessions({ _id: existing._id }, 'refresh-token-reuse');
    req.log?.warn({ sessionId }, 'refresh token reuse detected');
  }
  clearCookies(res);
  throw unauthorized('Your session has ended. Sign in again.', 'SESSION_ENDED');
}

// Role and status always come from the database, never from the token.
export async function resolveSession(accessToken) {
  if (!accessToken) throw unauthorized();
  let claims;
  try {
    claims = jwt.verify(accessToken, env.ACCESS_TOKEN_SECRET, { algorithms: ['HS256'], issuer: 'neo-city', audience: 'neo-city-app' });
  } catch {
    throw unauthorized();
  }
  const [session, user] = await Promise.all([
    Session.findOne({ _id: claims.sid, user: claims.sub, revokedAt: null, expiresAt: { $gt: new Date() } }).lean(),
    User.findById(claims.sub).lean(),
  ]);
  if (!session || !user || user.status !== 'active') throw unauthorized('Your session has ended. Sign in again.', 'SESSION_ENDED');
  return { session, user };
}

// Works after the access cookie has expired, but only for a caller who holds the refresh secret.
export async function endSession(req, res) {
  const current = await resolveSession(req.cookies?.nc_at).catch(() => null);
  const refresh = readRefreshCookie(req);
  if (current) await revokeSessions({ _id: current.session._id }, 'logout');
  else if (refresh) await revokeSessions({ _id: refresh.sessionId, $or: [{ refreshHash: refresh.presented }, { previousHash: refresh.presented }] }, 'logout');
  clearCookies(res);
}

const listeners = new Set();
export const onSessionsRevoked = (fn) => listeners.add(fn);
export async function revokeSessions(filter, reason) {
  const sessions = await Session.find({ ...filter, revokedAt: null }).select('_id').lean();
  await Session.updateMany({ _id: { $in: sessions.map((s) => s._id) } }, { revokedAt: new Date(), revokedReason: reason });
  for (const fn of listeners) fn(sessions.map((s) => String(s._id)));
  return sessions.length;
}
