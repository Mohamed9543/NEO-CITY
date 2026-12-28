import { z } from 'zod';
import { AREA_PER_PERSON, nearestDistrict, toLonLat } from '../../city/generator.js';
import { buildingEnergy } from '../../city/model.js';
import { findByRef, paginate, present, searchPattern } from '../../repositories/base.js';
import { twin } from '../../services/twin.js';
import { badRequest, conflict } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { districtCode, pageQuery, refParams, search } from '../../utils/schemas.js';
import { audit } from '../administration/audit.model.js';
import { Building, BUILDING_TYPES } from '../cities/city.models.js';

const STATUS = ['operational', 'maintenance', 'closed'];
const FACADE = { office: 'glass', residential: 'balcony', retail: 'civic', industrial: 'corrugated', civic: 'civic', hospital: 'ribbon', school: 'punched', transport: 'civic', hotel: 'punched' };
const FLOOR = { office: 3.9, residential: 3.1, retail: 4.6, industrial: 5.5, civic: 4.8, hospital: 4.2, school: 3.8, transport: 6, hotel: 3.4 };

const editable = {
  name: z.string().trim().min(3, 'Use at least 3 characters.').max(80),
  type: z.enum(BUILDING_TYPES),
  service: z.enum(['hospital', 'fire', 'police']).nullable(),
  floors: z.number().int().min(1).max(90),
  width: z.number().min(8).max(130),
  depth: z.number().min(8).max(130),
  efficiency: z.number().min(0.2).max(1),
  solarKw: z.number().min(0).max(2000),
  yearBuilt: z.number().int().min(1800).max(2100),
};
const createBody = z.object({
  ...editable, service: editable.service.default(null), efficiency: editable.efficiency.default(0.8), solarKw: editable.solarKw.default(0),
  yearBuilt: editable.yearBuilt.default(() => new Date().getFullYear()),
  x: z.number(), z: z.number(), rotation: z.number().min(-3.15).max(3.15).optional(),
});
const updateBody = z.object({ ...editable, status: z.enum(STATUS) }).partial().refine((b) => Object.keys(b).length, 'Nothing to change.');

const derived = (b) => {
  const grossArea = Math.round(b.width * b.depth * b.floors * 0.8);
  return { grossArea, capacity: Math.max(2, Math.round(grossArea / AREA_PER_PERSON[b.type])), height: Number((b.floors * FLOOR[b.type]).toFixed(1)) };
};

function assertFits(city, b, ignore) {
  const { minX, maxX, minZ, maxZ } = city.bounds;
  if (b.x < minX || b.x > maxX || b.z < minZ || b.z > maxZ) throw badRequest('That position is outside the city.');
  const radius = Math.min(b.width, b.depth) / 2;
  const hit = city.buildings.find((o) => o.code !== ignore && Math.hypot(o.x - b.x, o.z - b.z) < radius + Math.min(o.width, o.depth) / 2);
  if (hit) throw conflict(`That position overlaps ${hit.name}. Choose a free plot.`, 'PLOT_TAKEN');
  for (const road of city.roads) {
    const dx = road.b.x - road.a.x;
    const dz = road.b.z - road.a.z;
    const t = Math.min(1, Math.max(0, ((b.x - road.a.x) * dx + (b.z - road.a.z) * dz) / (dx * dx + dz * dz)));
    if (Math.hypot(road.a.x + t * dx - b.x, road.a.z + t * dz - b.z) < radius + road.width / 2) throw conflict(`That position is on ${road.name}. Choose a free plot.`, 'PLOT_TAKEN');
  }
  const [, riverZ] = city.river.path.reduce((a, p) => (Math.abs(p[0] - b.x) < Math.abs(a[0] - b.x) ? p : a));
  if (Math.abs(riverZ - b.z) < city.river.width / 2 + radius) throw conflict('That position is in the river. Choose a free plot.', 'PLOT_TAKEN');
}

const withLive = (doc) => {
  const building = present(doc);
  const e = buildingEnergy(twin.require(), building, new Date(), twin.now().weather);
  return { ...building, live: { demandKw: Number(e.demandKw.toFixed(1)), solarKw: Number(e.solarKw.toFixed(1)), occupancy: Number(e.occupancy.toFixed(2)), occupants: Math.round(e.occupancy * building.capacity) } };
};

export default defineRoutes('/buildings', 'Buildings', [
  {
    method: 'get', path: '/', permission: 'city:read', summary: 'Search buildings',
    query: z.object({
      ...pageQuery, q: search, district: districtCode.optional(), type: z.enum(BUILDING_TYPES).optional(), status: z.enum([...STATUS, 'archived']).optional(),
      facility: z.enum(['true']).optional(), solar: z.enum(['true']).optional(),
      near: z.string().regex(/^-?\d+(\.\d+)?,-?\d+(\.\d+)?$/, 'Use x,z in metres').optional(), radius: z.coerce.number().min(10).max(2000).default(200),
      sort: z.enum(['code', 'name', '-height', '-grossArea', '-solarKw', 'efficiency']).default('code'),
    }),
    handler: (req) => {
      const { page, limit, q, district, type, status, facility, solar, near, radius, sort } = req.input.query;
      const filter = { status: status ?? { $ne: 'archived' } };
      if (q) filter.$or = [{ name: searchPattern(q) }, { code: searchPattern(q) }];
      if (district) filter.district = district;
      if (type) filter.type = type;
      if (facility) filter.$and = [{ $or: [{ service: { $ne: null } }, { type: { $in: ['civic', 'hospital', 'school', 'transport'] } }] }];
      if (solar) filter.solarKw = { $gt: 0 };
      if (near) filter.location = { $geoWithin: { $centerSphere: [toLonLat(...near.split(',').map(Number)), radius / 6378100] } };
      return paginate(Building, filter, { page, limit, sort });
    },
  },
  { method: 'get', path: '/:id', permission: 'city:read', summary: 'Building detail with live energy use', params: refParams, handler: async (req) => withLive(await findByRef(Building, req.input.params.id, 'Building')) },
  {
    method: 'post', path: '/', permission: 'infrastructure:write', status: 201, summary: 'Add a building', body: createBody,
    handler: async (req) => {
      const city = twin.require();
      const body = req.input.body;
      assertFits(city, body);
      const last = await Building.findOne().sort({ code: -1 }).select('code').lean();
      const block = city.blocks.reduce((a, b) => (Math.hypot(b.x - body.x, b.z - body.z) < Math.hypot(a.x - body.x, a.z - body.z) ? b : a));
      const building = await Building.create({
        rotation: -block.angle, ...body, ...derived(body), city: city._id, code: `BLD-${String(Number(last?.code.slice(4) ?? 0) + 1).padStart(4, '0')}`,
        district: nearestDistrict(city.blocks, body.x, body.z), block: block.code, location: { type: 'Point', coordinates: toLonLat(body.x, body.z) },
        form: body.type === 'industrial' ? 'hall' : body.floors > 16 ? 'setback' : 'slab', facade: FACADE[body.type], tint: '#A9BCC6', seed: Math.ceil(Math.random() * 99999),
      });
      await audit(req, 'building.created', building.code, body);
      await twin.reload({ kind: 'building', code: building.code });
      return withLive(building);
    },
  },
  {
    method: 'patch', path: '/:id', permission: 'infrastructure:write', summary: 'Edit a building', params: refParams, body: updateBody,
    handler: async (req) => {
      const building = await findByRef(Building, req.input.params.id, 'Building');
      if (building.status === 'archived') throw conflict('This building is archived.');
      const changes = req.input.body;
      const resized = ['floors', 'width', 'depth', 'type'].some((k) => k in changes);
      Object.assign(building, changes);
      if (resized) {
        Object.assign(building, derived(building));
        assertFits(twin.require(), building, building.code);
      }
      await building.save();
      await audit(req, 'building.updated', building.code, changes);
      await twin.reload({ kind: 'building', code: building.code });
      return withLive(building);
    },
  },
  {
    method: 'delete', path: '/:id', permission: 'infrastructure:archive', summary: 'Archive a building', params: refParams,
    handler: async (req) => {
      const building = await findByRef(Building, req.input.params.id, 'Building');
      building.status = 'archived';
      await building.save();
      await audit(req, 'building.archived', building.code);
      await twin.reload({ kind: 'building', code: building.code });
      return null;
    },
  },
]);
