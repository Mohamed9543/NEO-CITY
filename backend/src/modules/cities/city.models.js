import mongoose from 'mongoose';

const { Schema } = mongoose;
const cityRef = { type: Schema.Types.ObjectId, ref: 'City', required: true, index: true };
const point = { type: { type: String, enum: ['Point'], default: 'Point' }, coordinates: { type: [Number], required: true } };
const status = (values) => ({ type: String, enum: [...values, 'archived'], default: values[0], index: true });
const options = { timestamps: true };

const citySchema = new Schema({
  slug: { type: String, required: true, unique: true },
  name: { type: String, required: true },
  seed: String,
  isSynthetic: { type: Boolean, default: true },
  utcOffsetMinutes: { type: Number, default: 60 },
  bounds: { minX: Number, maxX: Number, minZ: Number, maxZ: Number },
  river: { width: Number, path: [[Number]] },
  rail: { path: [[Number]] },
  blocks: [new Schema({ code: String, district: String, ground: String, corners: [[Number]], x: Number, z: Number, angle: Number, width: Number, depth: Number }, { _id: false })],
  revision: { type: Number, default: 1 }, // bumped whenever infrastructure changes
}, options);

const districtSchema = new Schema({
  city: cityRef, code: { type: String, required: true }, name: String, kind: String, color: String, description: String,
  x: Number, z: Number, areaM2: Number, greenAreaM2: Number, population: Number,
}, options);
districtSchema.index({ city: 1, code: 1 }, { unique: true });

export const BUILDING_TYPES = ['office', 'residential', 'retail', 'industrial', 'civic', 'hospital', 'school', 'transport', 'hotel'];
const buildingSchema = new Schema({
  city: cityRef, code: { type: String, required: true, unique: true }, name: { type: String, required: true },
  type: { type: String, enum: BUILDING_TYPES, index: true }, service: { type: String, enum: ['hospital', 'fire', 'police', null], default: null },
  district: { type: String, index: true }, block: String,
  x: Number, z: Number, rotation: { type: Number, default: 0 }, location: point,
  width: Number, depth: Number, floors: Number, height: Number,
  form: String, facade: String, tint: String, seed: Number,
  grossArea: Number, capacity: Number, yearBuilt: Number,
  efficiency: { type: Number, min: 0.2, max: 1 }, solarKw: { type: Number, min: 0, default: 0 },
  status: status(['operational', 'maintenance', 'closed']),
}, options);
buildingSchema.index({ location: '2dsphere' });
buildingSchema.index({ city: 1, status: 1, district: 1 });

const roadSchema = new Schema({
  city: cityRef, code: { type: String, required: true, unique: true }, name: { type: String, required: true },
  kind: { type: String, enum: ['ring', 'arterial', 'local'] }, isBridge: { type: Boolean, default: false, index: true },
  district: { type: String, index: true }, from: String, to: String,
  a: { x: Number, z: Number }, b: { x: Number, z: Number },
  length: Number, lanes: Number, speedLimit: Number, width: Number, capacity: Number, loadFactor: Number,
  status: status(['open', 'restricted', 'closed']),
}, options);

const intersectionSchema = new Schema({
  city: cityRef, code: { type: String, required: true, unique: true }, name: String,
  x: Number, z: Number, location: point, radius: Number, degree: Number, signalized: Boolean,
  cycleSeconds: { type: Number, min: 40, max: 180 }, greenShare: { type: Number, min: 0.2, max: 0.8 }, isGateway: Boolean,
  status: status(['operational', 'flashing', 'offline']),
}, options);
intersectionSchema.index({ location: '2dsphere' });

export const SENSOR_TYPES = ['traffic', 'air', 'weather', 'noise', 'energy', 'water'];
const sensorSchema = new Schema({
  city: cityRef, code: { type: String, required: true, unique: true }, name: { type: String, required: true },
  type: { type: String, enum: SENSOR_TYPES, index: true }, district: { type: String, index: true },
  road: { type: String, default: null }, building: { type: String, default: null },
  x: Number, z: Number, location: point, bias: { type: Number, default: 0 },
  status: status(['online', 'degraded', 'offline']),
}, options);
sensorSchema.index({ location: '2dsphere' });

const assetSchema = new Schema({
  city: cityRef, code: { type: String, required: true, unique: true }, name: { type: String, required: true },
  type: { type: String, enum: ['streetlight', 'park'], index: true }, district: { type: String, index: true },
  road: String, block: String, x: Number, z: Number, quantity: { type: Number, min: 0 },
  status: status(['operational', 'maintenance', 'offline']),
}, options);

// High-volume readings live in a native time-series collection with 30-day retention.
const readingSchema = new Schema({ at: Date, meta: { sensor: String, type: { type: String }, district: String }, value: Number }, {
  timeseries: { timeField: 'at', metaField: 'meta', granularity: 'minutes' }, expireAfterSeconds: 30 * 86400, autoCreate: true, versionKey: false,
});

// Hourly per-district records, kept for 120 days.
const hourly = (fields) => {
  const schema = new Schema({ city: { type: Schema.Types.ObjectId, required: true }, district: { type: String, required: true }, at: { type: Date, required: true }, synthetic: { type: Boolean, default: true }, ...fields }, { versionKey: false });
  schema.index({ city: 1, district: 1, at: 1 }, { unique: true });
  schema.index({ at: 1 }, { expireAfterSeconds: 120 * 86400 });
  return schema;
};

export const City = mongoose.model('City', citySchema);
export const District = mongoose.model('District', districtSchema);
export const Building = mongoose.model('Building', buildingSchema);
export const Road = mongoose.model('Road', roadSchema);
export const Intersection = mongoose.model('Intersection', intersectionSchema);
export const Sensor = mongoose.model('Sensor', sensorSchema);
export const Asset = mongoose.model('Asset', assetSchema);
export const SensorReading = mongoose.model('SensorReading', readingSchema);
export const TrafficRecord = mongoose.model('TrafficRecord', hourly({ vehicles: Number, averageSpeed: Number, congestion: Number, volume: Number }));
export const EnergyRecord = mongoose.model('EnergyRecord', hourly({ demandKwh: Number, solarKwh: Number, renewableKwh: Number, emissionsKg: Number }));
export const EnvironmentRecord = mongoose.model('EnvironmentRecord', hourly({ aqi: Number, pm25: Number, pm10: Number, co2: Number, noise: Number, temperature: Number, humidity: Number }));
