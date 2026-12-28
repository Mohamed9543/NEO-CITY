import { z } from 'zod';
import { cached } from '../../config/redis.js';
import { present, findByRef } from '../../repositories/base.js';
import { twin } from '../../services/twin.js';
import { badRequest, notFound } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { refParams } from '../../utils/schemas.js';
import { aqiCategory, buildingEnergy, cityState, ENGINE_NOTE } from '../../city/model.js';
import { Alert } from '../alerts/alert.model.js';
import { City } from './city.models.js';

// Slugs and ids both address a city. `require` keeps the twin and the requested city in step.
async function cityFor(id) {
  const city = twin.require();
  if (id === city.slug || id === city.id) return city;
  throw notFound('City');
}

export async function overview(city) {
  const state = twin.now();
  const sensors = city.sensors;
  const [critical, open] = await Promise.all([
    Alert.countDocuments({ status: { $ne: 'resolved' }, severity: 'critical' }),
    Alert.countDocuments({ status: { $ne: 'resolved' } }),
  ]);
  return {
    synthetic: true, note: ENGINE_NOTE, at: state.at, weather: state.weather,
    population: city.districts.reduce((s, d) => s + d.population, 0),
    traffic: state.traffic,
    energy: { demandKw: state.energy.demandKw, solarKw: state.energy.solarKw, windKw: state.energy.windKw, renewableRatio: state.energy.renewableRatio, emissionsKgPerHour: state.energy.emissionsKgPerHour },
    air: { ...state.air, category: aqiCategory(state.air.aqi) },
    sensors: { total: sensors.length, online: sensors.filter((s) => s.status === 'online').length, degraded: sensors.filter((s) => s.status === 'degraded').length, offline: sensors.filter((s) => s.status === 'offline').length },
    alerts: { open, critical },
    counts: { buildings: city.buildings.length, roads: city.roads.length, intersections: city.intersections.length, assets: city.assets.length },
  };
}

export default defineRoutes('/cities', 'City', [
  { method: 'get', path: '/', permission: 'city:read', summary: 'List cities', handler: async () => (await City.find().select('slug name isSynthetic revision').limit(50).lean()).map(present) },
  { method: 'get', path: '/:id', permission: 'city:read', summary: 'City profile', params: refParams, handler: async (req) => {
    const { id, slug, name, isSynthetic, bounds, revision, utcOffsetMinutes, districts } = await cityFor(req.input.params.id);
    return { id, slug, name, isSynthetic, bounds, revision, utcOffsetMinutes, districts };
  } },
  { method: 'get', path: '/:id/overview', permission: 'telemetry:read', summary: 'Current city-wide indicators', params: refParams, handler: async (req) => overview(await cityFor(req.input.params.id)) },
  {
    // The model is a pure function of time, so the 3D city can show any hour with today's infrastructure.
    method: 'get', path: '/:id/state', permission: 'telemetry:read', limit: { max: 120 }, summary: 'Modelled state of every road, building and district at a moment', params: refParams,
    query: z.object({ at: z.coerce.date().optional() }),
    handler: async (req) => {
      const city = await cityFor(req.input.params.id);
      const { at } = req.input.query;
      if (at && Math.abs(at - Date.now()) > 8 * 864e5) throw badRequest('Choose a time within eight days of now.');
      const state = at ? cityState(city, at) : twin.now();
      const { demandKw, solarKw, windKw, renewableRatio } = state.energy;
      return {
        synthetic: true, at: state.at, weather: state.weather, traffic: state.traffic, energy: { demandKw, solarKw, windKw, renewableRatio }, air: state.air,
        districts: state.environment,
        roads: state.roads.map((r) => [r.code, r.congestion, r.speed, r.vehicles, r.volume]),
        buildings: city.buildings.map((b) => { const e = buildingEnergy(city, b, state.at, state.weather); return [b.code, Number(e.demandKw.toFixed(1)), Number(e.solarKw.toFixed(1))]; }),
      };
    },
  },
  {
    // Everything the 3D engine needs in one bounded, cacheable response.
    method: 'get', path: '/:id/geometry', permission: 'city:read', summary: 'Full twin geometry', params: refParams,
    handler: async (req) => {
      const city = await cityFor(req.input.params.id);
      return cached(`geometry:${city.id}:${city.revision}`, 300, async () => {
        const { id, slug, name, seed, bounds, river, rail, blocks, revision, utcOffsetMinutes, districts, buildings, roads, intersections, sensors, assets } = city;
        return { id, slug, name, seed, bounds, river, rail, blocks, revision, utcOffsetMinutes, districts, buildings, roads, intersections, sensors, assets };
      });
    },
  },
]);
export { cityFor, findByRef };
