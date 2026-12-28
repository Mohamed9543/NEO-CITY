import { createHash, randomInt } from 'node:crypto';
import { EventEmitter } from 'node:events';
import { EUI } from '../../city/generator.js';
import { GRID_INTENSITY, OCCUPANCY, roadStates, WIND_FARM_KW } from '../../city/model.js';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { can } from '../../config/permissions.js';
import { findByRef, present } from '../../repositories/base.js';
import { twin } from '../../services/twin.js';
import { AppError, conflict, forbidden, unavailable } from '../../utils/errors.js';
import { CATALOG, parseParams } from './catalog.js';
import { Simulation, SimulationResult } from './simulation.models.js';

const POLL_MS = 400;
const MAX_ACTIVE_PER_USER = 3;
export const simulationEvents = new EventEmitter();
const active = new Map(); // id -> { frames, meta, timer }

async function call(method, path, body) {
  let response;
  try {
    response = await fetch(new URL(path, env.SIM_SERVICE_URL), {
      method, signal: AbortSignal.timeout(20e3),
      headers: { 'content-type': 'application/json', 'x-service-token': env.SIM_SERVICE_TOKEN },
      body: body && JSON.stringify(body),
    });
  } catch {
    throw unavailable('The simulation service is not reachable. Try again once it is running.', 'SIMULATION_OFFLINE');
  }
  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const message = typeof payload.detail === 'string' ? payload.detail : 'The simulation service rejected the request.';
    throw new AppError(response.status === 422 ? 422 : response.status === 429 ? 429 : response.status === 404 ? 404 : 502, 'SIMULATION_ERROR', message);
  }
  return payload;
}
export const simulationHealth = () => call('GET', '/health');

// The engines receive a snapshot of the city, so a run never depends on what changes afterwards.
export function buildSnapshot(city, hour) {
  const reference = new Date(Date.UTC(2026, 5, 10, hour ?? 8) - city.utcOffsetMinutes * 60e3); // an ordinary Wednesday
  const observed = Object.fromEntries(roadStates(city, reference, { smooth: true }).map((r) => [r.code, r.volume]));
  const pick = (list, keys) => list.map((item) => Object.fromEntries(keys.map((k) => [k, item[k]])));
  return {
    model: { occupancy: OCCUPANCY, eui: EUI, gridIntensity: GRID_INTENSITY, windFarmKw: WIND_FARM_KW },
    bounds: city.bounds,
    river: { width: city.river.width, path: city.river.path.filter(([x]) => Math.abs(x) <= 1000) },
    districts: pick(city.districts, ['code', 'name', 'kind', 'x', 'z', 'areaM2', 'greenAreaM2', 'population']),
    blocks: pick(city.blocks, ['code', 'district', 'ground', 'x', 'z', 'width', 'depth']),
    nodes: city.intersections.map((i) => ({ code: i.code, x: i.x, z: i.z, signalized: i.signalized && i.status === 'operational', isGateway: i.isGateway })),
    roads: city.roads.map((r) => ({ code: r.code, from: r.from, to: r.to, length: r.length, lanes: r.lanes, width: r.width, speedLimit: r.speedLimit, kind: r.kind, capacity: r.capacity, district: r.district, status: r.status, volume: observed[r.code] })),
    buildings: pick(city.buildings.filter((b) => b.status === 'operational'), ['code', 'type', 'district', 'x', 'z', 'width', 'depth', 'floors', 'grossArea', 'capacity', 'efficiency', 'solarKw']),
  };
}

const hashOf = (value) => createHash('sha256').update(JSON.stringify(value)).digest('hex');

export async function createSimulation(user, { type, name, description, params, randomSeed, speed }) {
  const parsed = parseParams(type, params);
  if (!parsed.success) {
    const details = parsed.error.issues.map((i) => ({ field: `params.${i.path.join('.')}`, message: i.message }));
    throw new AppError(422, 'VALIDATION_FAILED', details[0].message, details);
  }
  const city = twin.require();
  const unknown = [...(parsed.data.closedRoads ?? []), parsed.data.incidentRoad].filter((code) => code && !city.roadByCode[code]);
  if (unknown.length) throw new AppError(422, 'VALIDATION_FAILED', `Unknown road: ${unknown.join(', ')}.`);
  return Simulation.create({
    city: city._id, code: `SIM-${randomInt(16 ** 6).toString(16).toUpperCase().padStart(6, '0')}`, type, name, description,
    params: parsed.data, engineVersion: CATALOG[type].version, randomSeed: randomSeed ?? 1, speed, createdBy: user._id, createdByName: user.name,
  });
}

export async function controlled(user, ref) {
  const simulation = await findByRef(Simulation, ref, 'Simulation');
  if (String(simulation.createdBy) !== String(user._id) && !can(user.role, 'admin:users')) throw forbidden('Only the person who created this simulation can control it.', 'NOT_OWNER');
  return simulation;
}

async function finish(id, set) {
  clearTimeout(active.get(id)?.timer);
  active.delete(id);
  const doc = await Simulation.findByIdAndUpdate(id, set, { returnDocument: 'after' }).lean();
  if (doc) simulationEvents.emit('finished', present(doc));
  return doc;
}

async function poll(id) {
  const run = active.get(id);
  if (!run) return;
  const { commands } = run;
  try {
    const update = await call('GET', `/v1/runs/${id}?since=${run.frames.length}`);
    if (!active.has(id)) return;
    if (run.commands !== commands) return void (run.timer = setTimeout(() => poll(id), 0)); // asked before the latest pause or resume: ask again
    run.failures = 0;
    run.frames.push(...update.frames);
    if (update.status !== run.status || update.frames.length) {
      run.status = update.status;
      run.progress = update.progress;
      simulationEvents.emit('progress', { id, code: run.code, status: update.status, progress: update.progress, frames: update.frames, offset: run.frames.length - update.frames.length });
      await Simulation.updateOne({ _id: id, status: { $in: ['queued', 'running', 'paused'] } }, { status: ['queued', 'running', 'paused'].includes(update.status) ? update.status : 'running', progress: update.progress });
    }
    if (update.status === 'completed') {
      await SimulationResult.replaceOne({ simulation: id }, { simulation: id, result: update.result, frames: run.frames }, { upsert: true });
      await finish(id, { status: 'completed', progress: 1, summary: update.result.summary, resultHash: update.resultHash, finishedAt: new Date() });
      return;
    }
    if (update.status === 'failed') return void (await finish(id, { status: 'failed', error: update.error ?? 'The engine stopped unexpectedly.', finishedAt: new Date() }));
    if (update.status === 'stopped') return void (await finish(id, { status: 'stopped', finishedAt: new Date() }));
  } catch (error) {
    if (!active.has(id)) return;
    if (error.status === 404 || (run.failures = (run.failures ?? 0) + 1) > 15) {
      logger.warn({ id, err: error.message }, 'simulation lost');
      return void (await finish(id, { status: 'failed', error: 'The simulation service restarted during this run. Start it again.', finishedAt: new Date() }));
    }
  }
  const current = active.get(id);
  if (current) current.timer = setTimeout(() => poll(id), POLL_MS);
}

function track(simulation) {
  const id = String(simulation._id);
  active.set(id, { code: simulation.code, frames: [], status: simulation.status, progress: 0, commands: 0 });
  poll(id);
}

export async function startSimulation(user, ref, { speed } = {}) {
  const simulation = await controlled(user, ref);
  if (['queued', 'running', 'paused'].includes(simulation.status)) throw conflict('This simulation is already running.');
  if ((await Simulation.countDocuments({ createdBy: user._id, status: { $in: ['queued', 'running', 'paused'] } })) >= MAX_ACTIVE_PER_USER) {
    throw conflict(`You already have ${MAX_ACTIVE_PER_USER} simulations running. Stop one or wait for it to finish.`, 'TOO_MANY_RUNS');
  }
  const snapshot = buildSnapshot(twin.require(), simulation.params.hour);
  const input = { type: simulation.type, params: simulation.params, seed: simulation.randomSeed, city: snapshot };
  await call('POST', '/v1/runs', { ...input, runId: String(simulation._id), speed: speed ?? simulation.speed });
  Object.assign(simulation, { status: 'queued', progress: 0, error: undefined, summary: [], resultHash: undefined, startedAt: new Date(), finishedAt: undefined, inputHash: hashOf({ ...input, version: simulation.engineVersion }) });
  if (speed !== undefined) simulation.speed = speed;
  await simulation.save();
  await SimulationResult.deleteOne({ simulation: simulation._id });
  track(simulation);
  return simulation;
}

export async function commandSimulation(user, ref, command, body) {
  const simulation = await controlled(user, ref);
  const allowed = { pause: ['queued', 'running'], resume: ['paused'], stop: ['queued', 'running', 'paused'], speed: ['queued', 'running', 'paused'] }[command];
  const status = active.get(String(simulation._id))?.status ?? simulation.status; // the stored status can lag behind
  if (!allowed.includes(status)) throw conflict(`A ${status} simulation cannot ${command === 'speed' ? 'change speed' : command}.`);
  const reply = await call('POST', `/v1/runs/${simulation._id}/${command}`, body);
  if (command === 'speed') simulation.speed = body.speed;
  if (simulation.status !== reply.status && ['running', 'paused'].includes(reply.status)) simulation.status = reply.status;
  await simulation.save();
  const run = active.get(String(simulation._id));
  if (run && ['running', 'paused'].includes(reply.status)) {
    run.commands += 1;
    run.status = reply.status;
    simulationEvents.emit('progress', { id: String(simulation._id), code: run.code, status: run.status, progress: run.progress, frames: [], offset: run.frames.length });
  }
  if (command === 'stop') return finish(String(simulation._id), { status: 'stopped', finishedAt: new Date() });
  return simulation;
}

export async function resetSimulation(user, ref) {
  const simulation = await controlled(user, ref);
  if (['queued', 'running', 'paused'].includes(simulation.status)) await commandSimulation(user, ref, 'stop');
  await SimulationResult.deleteOne({ simulation: simulation._id });
  return Simulation.findByIdAndUpdate(simulation._id, { $set: { status: 'draft', progress: 0, summary: [] }, $unset: { error: 1, startedAt: 1, finishedAt: 1, resultHash: 1, inputHash: 1 } }, { returnDocument: 'after' });
}

export async function simulationResults(ref) {
  const simulation = await findByRef(Simulation, ref, 'Simulation');
  const id = String(simulation._id);
  const run = active.get(id);
  if (run) return { simulation: { ...present(simulation), status: run.status, progress: run.progress }, frames: run.frames, result: null };
  const stored = await SimulationResult.findOne({ simulation: id }).lean();
  return { simulation: present(simulation), frames: stored?.frames ?? [], result: stored?.result ?? null };
}

// Waits for a run to finish; used by NEO AI and the seed script.
export function waitForSimulation(id, timeoutMs = 60e3) {
  return new Promise((resolve, reject) => {
    const done = (doc) => { if (doc.id === String(id)) { cleanup(); resolve(doc); } };
    const timer = setTimeout(() => { cleanup(); reject(unavailable('The simulation is taking too long. Open the Simulation Center to follow it.')); }, timeoutMs);
    const cleanup = () => { clearTimeout(timer); simulationEvents.off('finished', done); };
    simulationEvents.on('finished', done);
  });
}

// After an API restart, pick up runs the engine still holds; `poll` marks lost ones as failed.
export async function recoverSimulations() {
  for (const simulation of await Simulation.find({ status: { $in: ['queued', 'running', 'paused'] } })) track(simulation);
}
export function stopTracking() {
  for (const { timer } of active.values()) clearTimeout(timer);
  active.clear();
}
