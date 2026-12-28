// Loads the generated city and the starter accounts. Safe to repeat: `reset` is needed to replace a city.
import { generateCity, toLonLat } from '../city/generator.js';
import { env, isProduction } from '../config/env.js';
import { backfillReadings, backfillRecords } from '../jobs/recorder.js';
import { hashPassword, randomToken } from '../modules/auth/crypto.js';
import { Asset, Building, City, District, EnergyRecord, EnvironmentRecord, Intersection, Road, Sensor, SensorReading, TrafficRecord } from '../modules/cities/city.models.js';
import { Alert, Notification } from '../modules/alerts/alert.model.js';
import { Simulation, SimulationResult } from '../modules/simulations/simulation.models.js';
import { createSimulation, simulationHealth, startSimulation, waitForSimulation } from '../modules/simulations/simulations.service.js';
import { User } from '../modules/users/user.model.js';
import { twin } from '../services/twin.js';

const CITY_MODELS = [District, Building, Road, Intersection, Sensor, Asset, TrafficRecord, EnergyRecord, EnvironmentRecord, Alert, Notification, Simulation, SimulationResult];

export async function seedCity({ reset = false, history = true } = {}) {
  if (await City.exists({})) {
    if (!reset) return false;
    await Promise.all([City, ...CITY_MODELS].map((m) => m.deleteMany({})));
    await SensorReading.collection.drop().catch(() => {});
    await SensorReading.createCollection();
  }
  const { districts, buildings, roads, intersections, sensors, assets, ...rest } = generateCity(env.SEED);
  const city = await City.create({ ...rest, slug: 'neo-city' });
  const at = (item) => ({ ...item, city: city._id, location: { type: 'Point', coordinates: toLonLat(item.x, item.z) } });
  const plain = (item) => ({ ...item, city: city._id });
  await Promise.all([
    District.insertMany(districts.map(plain)), Building.insertMany(buildings.map(at)), Road.insertMany(roads.map(plain)),
    Intersection.insertMany(intersections.map(at)), Sensor.insertMany(sensors.map(at)), Asset.insertMany(assets.map(plain)),
  ]);
  await twin.load();
  if (history) {
    await backfillRecords();
    await backfillReadings();
  }
  return true;
}

export async function seedUsers() {
  if (!env.SEED_PASSWORD) throw new Error('SEED_PASSWORD is not set. Run "node scripts/setup-env.mjs" or add it to .env.');
  const passwordHash = await hashPassword(env.SEED_PASSWORD);
  const domain = env.SEED_ADMIN_EMAIL.split('@')[1];
  const accounts = [
    { email: env.SEED_ADMIN_EMAIL, name: 'Platform Administrator', role: 'SUPER_ADMIN' },
    { email: `cityadmin@${domain}`, name: 'City Administrator', role: 'CITY_ADMIN' },
    { email: `analyst@${domain}`, name: 'Urban Analyst', role: 'URBAN_ANALYST' },
    { email: `operator@${domain}`, name: 'Control Room Operator', role: 'OPERATOR' },
    { email: `demo@${domain}`, name: 'Demo Visitor', role: 'VIEWER', isDemo: true, passwordHash: await hashPassword(randomToken()) },
  ].filter((a) => !isProduction || a.role === 'SUPER_ADMIN' || (a.isDemo && env.DEMO_MODE)); // no shared-password staff accounts in production
  for (const account of accounts) {
    await User.updateOne({ email: account.email }, { $setOnInsert: { passwordHash, emailVerifiedAt: new Date(), ...account } }, { upsert: true, setDefaultsOnInsert: true });
  }
  return accounts.map((a) => `${a.role.padEnd(14)} ${a.email}`);
}

// A few finished scenarios, so the comparison view has something real to show on first sign-in.
const SAMPLES = [
  { type: 'traffic', name: 'Morning peak, 20% more traffic', params: { trafficChange: 20, hour: 8 } },
  { type: 'traffic', name: 'Morning peak, Neo Bridge closed', params: { closedRoads: ['NEO_BRIDGE'], hour: 8 } },
  { type: 'energy', name: 'Solar on 80% of roofs, summer week', params: { solarAdoption: 80, season: 'summer', days: 7 } },
  { type: 'pollution', name: 'Half the traffic, 60% electric', params: { trafficChange: -50, evShare: 60 } },
  { type: 'urban_growth', name: 'Compact growth to 2041', params: { policy: 'compact', years: 15, annualGrowth: 2.5 } },
  { type: 'evacuation', name: 'Downtown at 14:00, pavements only', params: { district: 'DT', roadwayShare: 0 } },
];

export async function seedSimulations() {
  if (!(await simulationHealth().catch(() => null))) return null;
  if (await Simulation.exists({})) return 0;
  const city = await twin.load();
  const analyst = (await User.findOne({ role: 'URBAN_ANALYST' })) ?? (await User.findOne({ role: 'SUPER_ADMIN' }));
  const bridge = city.roads.find((r) => r.name === 'Neo Bridge').code;
  for (const { params, ...sample } of SAMPLES) {
    const simulation = await createSimulation(analyst, { ...sample, params: { ...params, ...(params.closedRoads && { closedRoads: [bridge] }) }, speed: 0 });
    const finished = waitForSimulation(simulation._id);
    await startSimulation(analyst, simulation.code, { speed: 0 });
    const { status, error } = await finished;
    if (status !== 'completed') throw new Error(`${sample.name}: ${error ?? status}`);
    await Simulation.updateOne({ _id: simulation._id }, { speed: 4 });
  }
  return SAMPLES.length;
}
