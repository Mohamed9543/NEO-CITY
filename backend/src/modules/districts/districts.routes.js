import { z } from 'zod';
import { twin } from '../../services/twin.js';
import { trafficDistricts } from '../../city/model.js';
import { notFound } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';

const live = (code) => {
  const state = twin.now();
  return {
    traffic: trafficDistricts(twin.city, state).find((d) => d.district === code),
    energy: state.energy.districts.find((d) => d.district === code),
    environment: state.environmentByDistrict[code],
  };
};

export default defineRoutes('/districts', 'Districts', [
  { method: 'get', path: '/', permission: 'city:read', summary: 'List districts with live indicators', handler: () => twin.require().districts.map((d) => ({ ...d, live: live(d.code) })) },
  {
    method: 'get', path: '/:id', permission: 'city:read', summary: 'District detail', params: z.object({ id: z.string().trim().min(2).max(24) }),
    handler: (req) => {
      const city = twin.require();
      const key = req.input.params.id;
      const district = city.districts.find((d) => d.code === key.toUpperCase() || d.id === key);
      if (!district) throw notFound('District');
      const own = (list) => list.filter((x) => x.district === district.code);
      return { ...district, live: live(district.code), counts: { buildings: own(city.buildings).length, roads: own(city.roads).length, sensors: own(city.sensors).length } };
    },
  },
]);
