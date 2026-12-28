import { z } from 'zod';
import { findByRef, paginate, present, searchPattern } from '../../repositories/base.js';
import { badRequest } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { pageQuery, ref, refParams, search } from '../../utils/schemas.js';
import { audit } from '../administration/audit.model.js';
import { CATALOG, TYPES } from './catalog.js';
import { Simulation, SimulationResult, STATUSES } from './simulation.models.js';
import * as service from './simulations.service.js';

const speed = z.number().min(0).max(64); // result frames per second; 0 = as fast as possible
const command = (name, summary, body) => ({
  method: 'post', path: `/:id/${name}`, permission: 'simulations:run', summary, params: refParams, ...(body && { body }),
  handler: async (req) => {
    const result = present(await service.commandSimulation(req.user, req.input.params.id, name, req.input.body));
    await audit(req, `simulation.${name}`, result.code, req.input.body);
    return result;
  },
});

export default defineRoutes('/simulations', 'Simulations', [
  { method: 'get', path: '/types', permission: 'simulations:read', summary: 'Simulation types and their parameters', handler: () => TYPES.map((type) => ({ type, ...CATALOG[type] })) },
  {
    method: 'get', path: '/compare', permission: 'simulations:read', summary: 'Compare completed simulations of one type',
    query: z.object({ ids: z.string().transform((v) => v.split(',')).pipe(z.array(ref).min(2, 'Choose at least two simulations.').max(4, 'Compare at most four simulations.')) }),
    handler: async (req) => {
      const simulations = await Promise.all(req.input.query.ids.map((id) => findByRef(Simulation, id, 'Simulation')));
      if (new Set(simulations.map((s) => s.type)).size > 1) throw badRequest('Choose simulations of the same type.');
      if (simulations.some((s) => s.status !== 'completed')) throw badRequest('Only completed simulations can be compared.');
      const results = await SimulationResult.find({ simulation: { $in: simulations.map((s) => s._id) } }).select('simulation result.charts').lean();
      return simulations.map((s) => {
        const stored = results.find((r) => String(r.simulation) === String(s._id));
        return { ...present(s), chart: stored?.result.charts?.[0] ?? null };
      });
    },
  },
  {
    method: 'get', path: '/', permission: 'simulations:read', summary: 'List simulations',
    query: z.object({ ...pageQuery, q: search, type: z.enum(TYPES).optional(), status: z.enum(STATUSES).optional(), mine: z.enum(['true']).optional() }),
    handler: (req) => {
      const { page, limit, q, type, status, mine } = req.input.query;
      const filter = { ...(type && { type }), ...(status && { status }), ...(mine && { createdBy: req.user._id }) };
      if (q) filter.$or = [{ name: searchPattern(q) }, { code: searchPattern(q) }];
      return paginate(Simulation, filter, { page, limit });
    },
  },
  {
    method: 'post', path: '/', permission: 'simulations:run', status: 201, limit: { max: 30 }, summary: 'Create a simulation',
    body: z.object({ type: z.enum(TYPES), name: z.string().trim().min(3, 'Give the scenario a name of at least 3 characters.').max(80), description: z.string().trim().max(400).optional(), params: z.record(z.string(), z.unknown()).default({}), randomSeed: z.number().int().min(1).max(999999).optional(), speed: speed.default(4) }),
    handler: async (req) => {
      const simulation = await service.createSimulation(req.user, req.input.body);
      await audit(req, 'simulation.created', simulation.code, { type: simulation.type });
      return present(simulation);
    },
  },
  { method: 'get', path: '/:id', permission: 'simulations:read', summary: 'Simulation detail', params: refParams, handler: async (req) => present(await findByRef(Simulation, req.input.params.id, 'Simulation')) },
  { method: 'get', path: '/:id/results', permission: 'simulations:read', summary: 'Results and playback frames', params: refParams, handler: (req) => service.simulationResults(req.input.params.id) },
  {
    method: 'post', path: '/:id/start', permission: 'simulations:run', limit: { max: 30 }, summary: 'Start or rerun', params: refParams, body: z.object({ speed: speed.optional() }).default({}),
    handler: async (req) => {
      const simulation = await service.startSimulation(req.user, req.input.params.id, req.input.body);
      await audit(req, 'simulation.started', simulation.code);
      return present(simulation);
    },
  },
  command('pause', 'Pause'),
  command('resume', 'Resume'),
  command('stop', 'Stop'),
  command('speed', 'Change playback speed while running', z.object({ speed })),
  { method: 'post', path: '/:id/reset', permission: 'simulations:run', summary: 'Discard results and return to draft', params: refParams, handler: async (req) => { const s = await service.resetSimulation(req.user, req.input.params.id); await audit(req, 'simulation.reset', s.code); return present(s); } },
]);
