import { z } from 'zod';
import { buildingEnergy, WIND_FARM_KW } from '../../city/model.js';
import { Page } from '../../repositories/base.js';
import { twin } from '../../services/twin.js';
import { defineRoutes } from '../../utils/routes.js';
import { dateRange, districtCode, pageQuery } from '../../utils/schemas.js';
import { analyse } from '../analytics/series.js';

export default defineRoutes('/energy', 'Energy', [
  {
    method: 'get', path: '/overview', permission: 'telemetry:read', summary: 'City-wide energy state',
    handler: () => {
      const state = twin.now();
      const buildings = twin.city.buildings;
      const area = buildings.reduce((s, b) => s + b.grossArea, 0) || 1;
      return {
        synthetic: true, at: state.at, ...state.energy, windCapacityKw: WIND_FARM_KW,
        solarCapacityKw: buildings.reduce((s, b) => s + b.solarKw, 0), solarBuildings: buildings.filter((b) => b.solarKw > 0).length,
        averageEfficiency: Number((buildings.reduce((s, b) => s + b.efficiency * b.grossArea, 0) / area).toFixed(3)),
      };
    },
  },
  {
    method: 'get', path: '/buildings', permission: 'telemetry:read', summary: 'Energy use by building',
    query: z.object({ ...pageQuery, limit: z.coerce.number().int().min(1).max(500).default(25), district: districtCode.optional(), sort: z.enum(['demand', 'intensity', 'efficiency', 'solar']).default('demand') }),
    handler: (req) => {
      const { page, limit, district, sort } = req.input.query;
      const state = twin.now();
      const rows = twin.city.buildings.filter((b) => !district || b.district === district).map((b) => {
        const e = buildingEnergy(twin.city, b, state.at, state.weather);
        return { code: b.code, name: b.name, type: b.type, district: b.district, grossArea: b.grossArea, efficiency: b.efficiency, solarCapacityKw: b.solarKw, demandKw: Number(e.demandKw.toFixed(1)), solarKw: Number(e.solarKw.toFixed(1)), intensity: Number(((e.demandKw * 1000) / b.grossArea).toFixed(1)) };
      });
      const by = { demand: (a, b) => b.demandKw - a.demandKw, intensity: (a, b) => b.intensity - a.intensity, efficiency: (a, b) => a.efficiency - b.efficiency, solar: (a, b) => b.solarCapacityKw - a.solarCapacityKw }[sort];
      rows.sort(by);
      return new Page(rows.slice((page - 1) * limit, page * limit), { page, limit, total: rows.length, pages: Math.max(1, Math.ceil(rows.length / limit)) });
    },
  },
  { method: 'get', path: '/history', permission: 'telemetry:read', summary: 'Energy history', query: z.object(dateRange), handler: (req) => analyse('energy', req.input.query) },
]);
