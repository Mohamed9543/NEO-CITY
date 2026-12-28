import { z } from 'zod';
import { defineRoutes } from '../../utils/routes.js';
import { dateRange } from '../../utils/schemas.js';
import { systemHealth } from '../administration/admin.routes.js';
import { Alert } from '../alerts/alert.model.js';
import { Report } from '../reports/reports.routes.js';
import { Simulation } from '../simulations/simulation.models.js';
import { analyse, resolvePeriod, totals } from './series.js';

const query = z.object({ ...dateRange, compare: z.enum(['previous']).optional() });

export default defineRoutes('/analytics', 'Analytics', [
  {
    method: 'get', path: '/overview', permission: 'telemetry:read', summary: 'Totals across every domain', query,
    handler: async (req) => {
      const period = resolvePeriod(req.input.query);
      const [traffic, energy, environment] = await Promise.all(['traffic', 'energy', 'environment'].map((d) => totals(d, period)));
      return { synthetic: true, period, traffic, energy, environment };
    },
  },
  {
    // Every role that can see telemetry can also read alerts, simulations and reports, so one permission covers the feed.
    method: 'get', path: '/activity', permission: 'telemetry:read', summary: 'What happened recently across the platform',
    handler: async () => {
      // Newly raised alerts have their own list; the feed shows what was done about them.
      const recent = (model, sort, select, filter = {}) => model.find(filter).sort({ [sort]: -1 }).limit(8).select(select).lean();
      const [alerts, simulations, reports] = await Promise.all([
        recent(Alert, 'updatedAt', 'code title history', { 'history.1': { $exists: true } }), recent(Simulation, 'finishedAt', 'code name status finishedAt createdByName', { finishedAt: { $ne: null } }), recent(Report, 'createdAt', 'code title createdAt createdByName'),
      ]);
      return [
        ...alerts.map((a) => { const last = a.history.at(-1); return { kind: 'alert', code: a.code, action: last.action, title: a.title, by: last.by, at: last.at }; }),
        ...simulations.map((s) => ({ kind: 'simulation', code: s.code, action: s.status, title: s.name, by: s.createdByName, at: s.finishedAt })),
        ...reports.map((r) => ({ kind: 'report', code: r.code, action: 'created', title: r.title, by: r.createdByName, at: r.createdAt })),
      ].sort((a, b) => b.at - a.at).slice(0, 8);
    },
  },
  {
    method: 'get', path: '/status', permission: 'telemetry:read', summary: 'Whether each part of the platform is working',
    handler: async () => {
      const { database, simulation, ai } = await systemHealth();
      return { api: 'up', database: database.status, simulation: simulation.status, ai: ai.available ? 'up' : 'not configured' };
    },
  },
  ...['traffic', 'energy', 'environment'].map((domain) => ({
    method: 'get', path: `/${domain}`, permission: 'telemetry:read', summary: `${domain} trends`, query, handler: (req) => analyse(domain, req.input.query),
  })),
]);
