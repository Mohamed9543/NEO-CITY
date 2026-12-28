// The only things NEO AI can do. Every tool is read-only except the bounded traffic what-if, each checks the
// caller's own permission, and none accepts a query, a path, a URL or code.
import { z } from 'zod';
import { can } from '../../config/permissions.js';
import { present } from '../../repositories/base.js';
import { twin } from '../../services/twin.js';
import { Alert } from '../alerts/alert.model.js';
import { byDistrict, resolvePeriod, series, totals } from '../analytics/series.js';
import { trafficDistricts } from '../../city/model.js';
import { TYPES } from '../simulations/catalog.js';
import { Simulation } from '../simulations/simulation.models.js';
import { createSimulation, simulationHealth, startSimulation, waitForSimulation } from '../simulations/simulations.service.js';

const nameOf = (code) => twin.city.districts.find((d) => d.code === code)?.name ?? code;
const named = (rows) => rows.map(({ district, ...rest }) => ({ district: nameOf(district), ...rest }));
const days = z.number().int().min(1).max(30).default(7).describe('How many past days to cover');

const TOOLS = [
  {
    name: 'get_current_state', permission: 'telemetry:read', schema: z.object({}),
    description: 'Current modelled state of every district: traffic, energy demand, solar output, air quality and noise, plus weather and the ten most congested roads.',
    run: () => {
      const s = twin.now();
      const roads = [...s.roads].sort((a, b) => b.congestion - a.congestion).slice(0, 10);
      return {
        at: s.at, weather: s.weather, city: { ...s.traffic, demandKw: s.energy.demandKw, renewableRatio: s.energy.renewableRatio, aqi: s.air.aqi },
        traffic: named(trafficDistricts(twin.city, s)), energy: named(s.energy.districts), environment: named(s.environment),
        mostCongestedRoads: roads.map((r) => ({ code: r.code, name: twin.city.roadByCode[r.code].name, district: nameOf(r.district), congestion: r.congestion, speed: r.speed, status: r.status })),
      };
    },
  },
  {
    name: 'get_history', permission: 'telemetry:read', schema: z.object({ domain: z.enum(['traffic', 'energy', 'environment']), days }),
    description: 'Totals, per-district averages and a daily or hourly trend for one domain, with the previous equal period for comparison.',
    run: async ({ domain, days: d }) => {
      const period = resolvePeriod({}, d);
      const before = { from: new Date(period.from - (period.to - period.from)), to: period.from };
      const [total, previous, districts, trend] = await Promise.all([totals(domain, period), totals(domain, before), byDistrict(domain, period), series(domain, period)]);
      const step = Math.max(1, Math.ceil(trend.points.length / 48));
      return { period, total, previous, districts: named(districts), unit: trend.unit, points: trend.points.filter((_, i) => i % step === 0) };
    },
  },
  {
    name: 'find_anomalies', permission: 'telemetry:read', schema: z.object({ domain: z.enum(['traffic', 'energy', 'environment']), days }),
    description: 'Hours in which a district departed most from its own usual level for that hour of day (robust z-score).',
    run: async ({ domain, days: d }) => {
      // `floor` stops tiny night-time wobbles from looking like large deviations.
      const [key, floor] = { traffic: ['congestion', 0.04], energy: ['demandKwh', 150], environment: ['pm25', 2] }[domain];
      const found = [];
      await Promise.all(twin.require().districts.map(async ({ code }) => {
        const { points } = await series(domain, { ...resolvePeriod({}, Math.min(d, 8)), district: code });
        for (const group of Object.values(Object.groupBy(points, (p) => p.at.getUTCHours()))) {
          const values = group.map((p) => p[key]).sort((a, b) => a - b);
          const median = values[Math.floor(values.length / 2)];
          const spread = [...values].map((v) => Math.abs(v - median)).sort((a, b) => a - b)[Math.floor(values.length / 2)] * 1.4826;
          for (const p of group) found.push({ district: nameOf(code), at: p.at, metric: key, value: p[key], usual: median, score: Number(((p[key] - median) / Math.max(spread, floor)).toFixed(1)) });
        }
      }));
      return found.filter((f) => Math.abs(f.score) > 3).sort((a, b) => Math.abs(b.score) - Math.abs(a.score)).slice(0, 12);
    },
  },
  {
    name: 'get_alerts', permission: 'alerts:read', schema: z.object({}), description: 'Unresolved alerts, most severe first.',
    run: async () => (await Alert.find({ status: { $ne: 'resolved' } }).sort({ rank: -1, createdAt: -1 }).limit(20).select('code category severity title message district status createdAt').lean()).map(present),
  },
  {
    name: 'list_simulations', permission: 'simulations:read', schema: z.object({ type: z.enum(TYPES).optional() }),
    description: 'The 20 most recent completed simulations with their parameters and baseline-versus-scenario results. Use it to compare scenarios.',
    run: async ({ type }) => (await Simulation.find({ status: 'completed', ...(type && { type }) }).sort({ finishedAt: -1 }).limit(20).select('code name type params summary finishedAt').lean()).map(present),
  },
  {
    name: 'run_traffic_what_if', permission: 'simulations:run', schema: z.object({ trafficChange: z.number().min(-80).max(150).describe('Percent change in demand'), hour: z.number().int().min(0).max(23).default(8), closedRoads: z.array(z.string().regex(/^RD-\d{3,}$/)).max(5).default([]) }),
    description: 'Runs a real 30-minute traffic simulation and returns baseline versus scenario. The run is saved in the Simulation Center.',
    run: async ({ trafficChange, hour, closedRoads }, user) => {
      await simulationHealth(); // fail before a draft is saved if the service is down
      const label = [trafficChange && `${trafficChange > 0 ? '+' : ''}${trafficChange}% traffic`, closedRoads.length && `${closedRoads.join(', ')} closed`].filter(Boolean).join(', ') || 'No change';
      const simulation = await createSimulation(user, { type: 'traffic', name: `NEO AI: ${label} at ${hour}:00`, params: { trafficChange, hour, closedRoads, durationMinutes: 30 }, speed: 0 });
      const finished = waitForSimulation(simulation._id);
      finished.catch(() => {}); // handled below; avoids an unhandled rejection if the start fails first
      await startSimulation(user, simulation.code, { speed: 0 });
      const done = await finished;
      return { code: done.code, status: done.status, error: done.error, summary: done.summary };
    },
  },
];

export function toolsFor(user) {
  return TOOLS.filter((t) => can(user.role, t.permission)).map(({ name, description, schema, run }) => ({
    name, description, schema, run: async (input) => run(schema.parse(input ?? {}), user),
  }));
}
