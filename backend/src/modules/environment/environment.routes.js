import { z } from 'zod';
import { aqiCategory } from '../../city/model.js';
import { twin } from '../../services/twin.js';
import { defineRoutes } from '../../utils/routes.js';
import { dateRange } from '../../utils/schemas.js';
import { analyse } from '../analytics/series.js';

export default defineRoutes('/environment', 'Environment', [
  {
    method: 'get', path: '/overview', permission: 'telemetry:read', summary: 'City-wide environmental state',
    handler: () => {
      const { at, weather, environment, air } = twin.now();
      const mean = (key) => Number((environment.reduce((s, e) => s + e[key], 0) / environment.length).toFixed(1));
      return {
        synthetic: true, at, weather, aqi: air.aqi, category: aqiCategory(air.aqi), worstDistrict: air.worst,
        pm25: mean('pm25'), pm10: mean('pm10'), co2: Math.round(mean('co2')), noise: mean('noise'), temperature: mean('temperature'), humidity: weather.humidity,
        districts: environment.map((e) => ({ ...e, category: aqiCategory(e.aqi) })),
      };
    },
  },
  { method: 'get', path: '/measurements', permission: 'telemetry:read', summary: 'Modelled environmental history', query: z.object(dateRange), handler: (req) => analyse('environment', req.input.query) },
]);
