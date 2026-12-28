import { createServer } from 'node:http';
import { io as connect } from 'socket.io-client';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

// A stand-in for the Python service with the same contract. The real one is covered by pytest and the E2E tests.
const runs = new Map();
const FRAMES = [{ t: 1 }, { t: 2 }, { t: 3 }];
const fake = createServer((req, res) => {
  const reply = (status, body) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(body)); };
  if (req.headers['x-service-token'] !== process.env.SIM_SERVICE_TOKEN && req.url !== '/health') return reply(401, { detail: 'no' });
  const [, , , id, command] = req.url.split('?')[0].split('/');
  let text = '';
  req.on('data', (d) => { text += d; });
  req.on('end', () => {
    if (req.url === '/health') return reply(200, { status: 'ok', version: 'test', activeRuns: 0 });
    if (req.method === 'POST' && !id) { const body = JSON.parse(text); runs.set(body.runId, { polls: 0, status: 'running', ...(body.params.trafficChange === 13 && { lost: true }) }); return reply(202, { status: 'queued' }); }
    const run = runs.get(id);
    if (!run || run.lost) return reply(404, { detail: 'Run not found' });
    if (command) { run.status = { pause: 'paused', resume: 'running', stop: 'stopped' }[command] ?? run.status; return reply(200, { status: run.status }); }
    if (run.status === 'running' && ++run.polls >= 3) run.status = 'completed';
    const done = run.status === 'completed';
    const since = Number(new URL(req.url, 'http://x').searchParams.get('since'));
    return reply(200, { status: run.status, progress: Math.min(1, run.polls / 3), error: null, frames: FRAMES.slice(since, run.polls), result: done ? { summary: [{ key: 'speed', label: 'Speed', unit: 'km/h', baseline: 20, scenario: 18, better: 'higher' }], charts: [{ key: 'speed', points: [{ x: 1 }] }] } : null, resultHash: done ? 'abc' : null });
  });
});
await new Promise((resolve) => { fake.listen(0, '127.0.0.1', resolve); });
process.env.SIM_SERVICE_URL = `http://127.0.0.1:${fake.address().port}`;

const { app, signIn, start, stop } = await import('./helpers.js');
const { broadcast, createSockets } = await import('../src/sockets/index.js');
const { waitForSimulation, stopTracking } = await import('../src/modules/simulations/simulations.service.js');

const server = createServer(app);
const io = createSockets(server);
let url, analyst, other, demo;
beforeAll(async () => {
  await start();
  await new Promise((resolve) => { server.listen(0, '127.0.0.1', resolve); });
  url = `http://127.0.0.1:${server.address().port}`;
  [analyst, other, demo] = [await signIn('URBAN_ANALYST'), await signIn('SUPER_ADMIN'), await signIn('VIEWER')];
});
afterAll(async () => { stopTracking(); await io.close(); fake.close(); await stop(); });

const open = (client, headers = {}) => new Promise((resolve, reject) => {
  const socket = connect(url, { reconnection: false, forceNew: true, transports: ['websocket'], extraHeaders: { ...(client && { cookie: `nc_at=${client.jar.nc_at}` }), ...headers } });
  socket.on('connect', () => resolve(socket));
  socket.on('connect_error', reject);
});

describe('live updates', () => {
  it('refuses strangers and foreign origins', async () => {
    await expect(open()).rejects.toThrow('UNAUTHENTICATED');
    await expect(open(analyst, { origin: 'https://evil.example' })).rejects.toThrow();
  });
  it('delivers only subscribed channels and validates every message', async () => {
    const socket = await open(demo);
    const seen = [];
    socket.onAny((name) => seen.push(name));
    broadcast(io);
    expect(await socket.emitWithAck('subscribe', { channel: 'telemetry' })).toEqual({ ok: true });
    for (const bad of [null, { channel: 'admin' }, { channel: 'simulation' }, { channel: 'simulation', id: { $ne: 1 } }]) expect((await socket.emitWithAck('subscribe', bad)).ok).toBe(false);
    const update = new Promise((resolve) => { socket.once('telemetry', resolve); });
    broadcast(io);
    expect((await update).roads.length).toBeGreaterThan(100);
    expect(seen).toEqual(['telemetry']);
    let last;
    for (let i = 0; i < 40; i++) last = await socket.emitWithAck('subscribe', { channel: 'telemetry' });
    expect(last.error).toBe('RATE_LIMITED');
    socket.close();
  });
  it('disconnects as soon as the session is revoked', async () => {
    const person = await signIn('OPERATOR');
    const socket = await open(person);
    const gone = new Promise((resolve) => { socket.on('disconnect', resolve); });
    await person.post('/auth/logout');
    await gone;
    expect(socket.connected).toBe(false);
  });
});

describe('simulations', () => {
  const create = async (params = {}) => (await analyst.post('/simulations', { type: 'traffic', name: 'Test run', params })).body.data;
  it('validates parameters against the catalog', async () => {
    const tooMuch = await analyst.post('/simulations', { type: 'traffic', name: 'Test run', params: { trafficChange: 999 } });
    expect(tooMuch.body.error.details[0].field).toBe('params.trafficChange');
    expect((await analyst.post('/simulations', { type: 'traffic', name: 'Test run', params: { closedRoads: ['RD-999'] } })).status).toBe(422);
    expect((await analyst.post('/simulations', { type: 'traffic', name: 'Test run', params: { shell: 'rm' } })).status).toBe(422);
  });
  it('streams progress, stores results and records what was run', async () => {
    const simulation = await create({ trafficChange: 20 });
    const socket = await open(demo);
    await socket.emitWithAck('subscribe', { channel: 'simulation', id: simulation.id });
    const frames = [];
    socket.on('simulation:progress', (u) => frames.push(...u.frames));
    const finished = waitForSimulation(simulation.id, 15e3);
    expect((await analyst.post(`/simulations/${simulation.id}/start`, {})).body.data.status).toBe('queued');
    expect((await analyst.post(`/simulations/${simulation.id}/start`, {})).status).toBe(409);
    expect((await finished).status).toBe('completed');
    const { data } = (await demo.get(`/simulations/${simulation.id}/results`)).body;
    expect(data.frames).toEqual(FRAMES);
    expect(frames).toEqual(FRAMES);
    expect(data.simulation).toMatchObject({ status: 'completed', progress: 1, resultHash: 'abc', randomSeed: 1, engineVersion: '1.0.0' });
    expect(data.simulation.inputHash).toMatch(/^[0-9a-f]{64}$/);
    socket.close();
  });
  it('lets only the owner or an administrator control a run', async () => {
    const mine = (await other.post('/simulations', { type: 'traffic', name: 'Not yours', params: {} })).body.data;
    expect((await analyst.post(`/simulations/${mine.id}/start`, {})).body.error.code).toBe('NOT_OWNER');
    const theirs = await create();
    expect((await other.post(`/simulations/${theirs.id}/start`, {})).status).toBe(200);
    expect((await other.post(`/simulations/${theirs.id}/pause`)).body.data.status).toBe('paused');
    // The page reads the run again right after a command; it must never get the status from before it.
    expect((await other.get(`/simulations/${theirs.id}/results`)).body.data.simulation.status).toBe('paused');
    expect((await other.post(`/simulations/${theirs.id}/resume`)).body.data.status).toBe('running');
    expect((await other.post(`/simulations/${theirs.id}/stop`)).body.data.status).toBe('stopped');
    expect((await other.post(`/simulations/${theirs.id}/reset`)).body.data.status).toBe('draft');
  });
  it('fails clearly when the service loses a run', async () => {
    const simulation = await create({ trafficChange: 13 });
    const finished = waitForSimulation(simulation.id, 15e3);
    await analyst.post(`/simulations/${simulation.id}/start`, {});
    expect(await finished).toMatchObject({ status: 'failed', error: expect.stringContaining('restarted') });
  });
});
