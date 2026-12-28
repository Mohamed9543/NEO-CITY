// Roads, intersections, sensors and assets share the same list / detail / edit / archive behaviour.
import { z } from 'zod';
import { nearestDistrict, toLonLat } from '../../city/generator.js';
import { sensorValue, SENSOR_UNITS } from '../../city/model.js';
import { findByRef, paginate, present, searchPattern } from '../../repositories/base.js';
import { twin } from '../../services/twin.js';
import { badRequest, conflict, notFound } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { districtCode, pageQuery, refParams, search } from '../../utils/schemas.js';
import { audit } from '../administration/audit.model.js';
import { Asset, Intersection, Road, Sensor, SENSOR_TYPES, SensorReading } from '../cities/city.models.js';

const name = z.string().trim().min(3, 'Use at least 3 characters.').max(80);

function resource({ base, tag, kind, label, model, query = {}, filters = () => ({}), update, live = (d) => d, extra = [], create }) {
  const statuses = model.schema.path('status').enumValues;
  const editable = statuses.filter((s) => s !== 'archived');
  const changed = async (req, doc, action, details) => {
    await audit(req, `${kind}.${action}`, doc.code, details);
    await twin.reload({ kind, code: doc.code });
  };
  return defineRoutes(base, tag, [
    {
      method: 'get', path: '/', permission: 'city:read', summary: `Search ${tag.toLowerCase()}`,
      query: z.object({ ...pageQuery, q: search, district: districtCode.optional(), status: z.enum(statuses).optional(), ...query }),
      handler: (req) => {
        const { page, limit, q, district, status, ...rest } = req.input.query;
        const filter = { status: status ?? { $ne: 'archived' }, ...filters(rest) };
        if (q) filter.$or = [{ name: searchPattern(q) }, { code: searchPattern(q) }];
        if (district) filter.district = district;
        return paginate(model, filter, { page, limit, sort: 'code', map: (d) => live(present(d)) });
      },
    },
    { method: 'get', path: '/:id', permission: 'city:read', summary: `${label} detail`, params: refParams, handler: async (req) => live(present(await findByRef(model, req.input.params.id, label))) },
    ...(create ? [{
      method: 'post', path: '/', permission: 'infrastructure:write', status: 201, summary: `Add a ${label.toLowerCase()}`, body: create.body,
      handler: async (req) => {
        const doc = await model.create({ city: twin.require()._id, ...(await create.build(req.input.body)) });
        await changed(req, doc, 'created', req.input.body);
        return live(present(doc));
      },
    }] : []),
    {
      method: 'patch', path: '/:id', permission: 'infrastructure:write', summary: `Edit a ${label.toLowerCase()}`, params: refParams,
      body: z.object({ name, status: z.enum(editable), ...update }).partial().refine((b) => Object.keys(b).length, 'Nothing to change.'),
      handler: async (req) => {
        const doc = await findByRef(model, req.input.params.id, label);
        if (doc.status === 'archived') throw conflict(`This ${label.toLowerCase()} is archived.`);
        doc.set(req.input.body);
        if (kind === 'road' && 'lanes' in req.input.body) doc.capacity = doc.lanes * 2 * 900;
        await doc.save();
        await changed(req, doc, 'updated', req.input.body);
        return live(present(doc));
      },
    },
    {
      method: 'delete', path: '/:id', permission: 'infrastructure:archive', summary: `Archive a ${label.toLowerCase()}`, params: refParams,
      handler: async (req) => {
        const doc = await findByRef(model, req.input.params.id, label);
        doc.status = 'archived';
        await doc.save();
        await changed(req, doc, 'archived');
        return null;
      },
    },
    ...extra,
  ]);
}

const nextCode = async (model, prefix, width) => {
  const last = await model.findOne({ code: new RegExp(`^${prefix}-\\d+$`) }).sort({ code: -1 }).select('code').lean();
  return `${prefix}-${String(Number(last?.code.split('-')[1] ?? 0) + 1).padStart(width, '0')}`;
};
const inCity = (x, z) => {
  const { minX, maxX, minZ, maxZ } = twin.require().bounds;
  if (x < minX || x > maxX || z < minZ || z > maxZ) throw badRequest('That position is outside the city.');
};

export const roads = resource({
  base: '/roads', tag: 'Roads', kind: 'road', label: 'Road', model: Road,
  query: { kind: z.enum(['ring', 'arterial', 'local']).optional(), bridge: z.enum(['true']).optional() },
  filters: ({ kind, bridge }) => ({ ...(kind && { kind }), ...(bridge && { isBridge: true }) }),
  update: { speedLimit: z.number().int().min(10).max(110), lanes: z.number().int().min(1).max(4) },
  live: (road) => ({ ...road, live: twin.now().roadByCode[road.code] ?? null }),
  create: {
    body: z.object({ name, from: z.string().regex(/^IX-\d{3}$/, 'Choose a start intersection.'), to: z.string().regex(/^IX-\d{3}$/, 'Choose an end intersection.'), kind: z.enum(['arterial', 'local']).default('local') }),
    build: async (body) => {
      const city = twin.require();
      const a = city.intersections.find((i) => i.code === body.from);
      const b = city.intersections.find((i) => i.code === body.to);
      if (!a || !b) throw notFound('Intersection');
      if (a === b) throw badRequest('Choose two different intersections.');
      if (city.roads.some((r) => [r.from, r.to].includes(a.code) && [r.from, r.to].includes(b.code))) throw conflict('Those intersections are already connected.');
      const length = Math.hypot(a.x - b.x, a.z - b.z);
      if (length > 400) throw badRequest('Those intersections are too far apart for one road segment (400 m maximum).');
      const lanes = body.kind === 'arterial' ? 2 : 1;
      const [mx, mz] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
      const [, riverZ] = city.river.path.reduce((p, q) => (Math.abs(q[0] - mx) < Math.abs(p[0] - mx) ? q : p));
      return {
        ...body, code: await nextCode(Road, 'RD', 3), district: nearestDistrict(city.blocks, mx, mz), a: { x: a.x, z: a.z }, b: { x: b.x, z: b.z },
        length: Number(length.toFixed(1)), lanes, speedLimit: lanes === 2 ? 50 : 40, width: lanes === 2 ? 19 : 11, capacity: lanes * 1800, loadFactor: 1,
        isBridge: Math.sign(a.z - riverZ) !== Math.sign(b.z - riverZ),
      };
    },
  },
});

export const intersections = resource({
  base: '/intersections', tag: 'Intersections', kind: 'intersection', label: 'Intersection', model: Intersection,
  update: { cycleSeconds: z.number().int().min(40).max(180), greenShare: z.number().min(0.2).max(0.8) },
});

export const sensors = resource({
  base: '/sensors', tag: 'Sensors', kind: 'sensor', label: 'Sensor', model: Sensor,
  query: { type: z.enum(SENSOR_TYPES).optional() },
  filters: ({ type }) => (type ? { type } : {}),
  update: {},
  live: (sensor) => {
    const state = twin.now();
    return { ...sensor, live: { value: sensorValue(twin.city, sensor, state), unit: SENSOR_UNITS[sensor.type], at: state.at } };
  },
  create: {
    body: z.object({ name, type: z.enum(['air', 'weather', 'noise', 'water']), x: z.number(), z: z.number() }),
    build: async (body) => {
      inCity(body.x, body.z);
      return { ...body, code: await nextCode(Sensor, 'SN', 3), district: nearestDistrict(twin.require().blocks, body.x, body.z), location: { type: 'Point', coordinates: toLonLat(body.x, body.z) } };
    },
  },
  extra: [{
    method: 'get', path: '/:id/readings', permission: 'telemetry:read', summary: 'Historical readings, bucketed', params: refParams,
    query: z.object({ hours: z.coerce.number().int().min(1).max(720).default(24) }),
    handler: async (req) => {
      const sensor = await findByRef(Sensor, req.input.params.id, 'Sensor');
      const { hours } = req.input.query;
      const binSize = hours <= 6 ? 10 : hours <= 24 ? 20 : hours <= 72 ? 60 : 360; // minutes: at most ~120 points
      const points = await SensorReading.aggregate([
        { $match: { 'meta.sensor': sensor.code, at: { $gte: new Date(Date.now() - hours * 3600e3) } } },
        { $group: { _id: { $dateTrunc: { date: '$at', unit: 'minute', binSize } }, value: { $avg: '$value' }, min: { $min: '$value' }, max: { $max: '$value' } } },
        { $sort: { _id: 1 } },
        { $project: { _id: 0, at: '$_id', value: { $round: ['$value', 1] }, min: 1, max: 1 } },
      ]);
      return { sensor: sensor.code, unit: SENSOR_UNITS[sensor.type], synthetic: true, points };
    },
  }],
});

export const assets = resource({
  base: '/assets', tag: 'Assets', kind: 'asset', label: 'Asset', model: Asset,
  query: { type: z.enum(['streetlight', 'park']).optional() },
  filters: ({ type }) => (type ? { type } : {}),
  update: { quantity: z.number().int().min(0).max(100000) },
});
