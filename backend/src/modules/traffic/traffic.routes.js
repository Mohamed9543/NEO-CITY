import { z } from 'zod';
import { levelOfService, trafficDistricts } from '../../city/model.js';
import { twin } from '../../services/twin.js';
import { defineRoutes } from '../../utils/routes.js';
import { districtCode } from '../../utils/schemas.js';
import { Alert } from '../alerts/alert.model.js';
import { present } from '../../repositories/base.js';

const query = z.object({ district: districtCode.optional() });

export default defineRoutes('/traffic', 'Traffic', [
  {
    method: 'get', path: '/overview', permission: 'telemetry:read', summary: 'Network-wide traffic state',
    handler: async () => {
      const state = twin.now();
      const open = state.roads.filter((r) => r.status !== 'closed');
      const incidents = await Alert.find({ category: 'traffic', status: { $ne: 'resolved' } }).sort({ createdAt: -1 }).limit(20).lean();
      // Travel time index: modelled time over free-flow time (1.0 = no delay), weighted by volume.
      const volume = open.reduce((s, r) => s + r.volume, 0) || 1;
      const travelTimeIndex = Number((open.reduce((s, r) => s + r.volume / (1 - Math.min(0.95, r.congestion)), 0) / volume).toFixed(2));
      const minutesAcross = open.filter((r) => twin.city.roadByCode[r.code].kind === 'arterial').reduce((s, r) => s + r.travelTime, 0) / 60;
      return {
        synthetic: true, at: state.at, ...state.traffic, travelTimeIndex, arterialMinutes: Number((minutesAcross / 6).toFixed(1)),
        levels: Object.entries(Object.groupBy(open, (r) => r.los)).map(([los, list]) => ({ los, roads: list.length })).sort((a, b) => a.los.localeCompare(b.los)),
        districts: trafficDistricts(twin.city, state), incidents: incidents.map(present),
      };
    },
  },
  {
    method: 'get', path: '/roads', permission: 'telemetry:read', summary: 'State of every road', query,
    handler: (req) => twin.now().roads.filter((r) => !req.input.query.district || r.district === req.input.query.district).map((r) => {
      const { name, kind, isBridge, speedLimit, length } = twin.city.roadByCode[r.code];
      return { ...r, name, kind, isBridge, speedLimit, length };
    }),
  },
  {
    method: 'get', path: '/intersections', permission: 'telemetry:read', summary: 'State of every intersection',
    handler: () => {
      const state = twin.now();
      return twin.city.intersections.map((ix) => {
        const legs = state.roads.filter((r) => { const road = twin.city.roadByCode[r.code]; return (road.from === ix.code || road.to === ix.code) && r.status !== 'closed'; });
        const congestion = legs.length ? Math.max(...legs.map((r) => r.congestion)) : 0;
        const ratio = Math.min(0.98, legs.reduce((s, r) => s + r.volumeRatio, 0) / Math.max(1, legs.length));
        // Uniform delay term of Webster's formula.
        const g = ix.greenShare;
        const delay = ix.signalized ? (0.5 * ix.cycleSeconds * (1 - g) ** 2) / (1 - Math.min(0.95, ratio * g)) : 2;
        return { code: ix.code, name: ix.name, status: ix.status, signalized: ix.signalized, cycleSeconds: ix.cycleSeconds, greenShare: g, volume: Math.round(legs.reduce((s, r) => s + r.volume, 0) / 2), delay: Number(delay.toFixed(1)), congestion, los: levelOfService(congestion) };
      });
    },
  },
]);
