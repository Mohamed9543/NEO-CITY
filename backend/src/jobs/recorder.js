// Writes hourly records and sensor readings, and backfills any hours missed while the server was off.
import { cityState, sensorValue, trafficDistricts } from '../city/model.js';
import { EnergyRecord, EnvironmentRecord, SensorReading, TrafficRecord } from '../modules/cities/city.models.js';
import { twin } from '../services/twin.js';

const HOUR = 3600e3;
const HISTORY_DAYS = 35;
const READING_STEP = 10 * 60e3;
const READING_HOURS = 48;

export function hourlyRecords(city, at) {
  const state = cityState(city, at);
  const base = (district) => ({ city: city._id, district, at });
  return {
    traffic: trafficDistricts(city, state).map(({ district, ...t }) => ({ ...base(district), ...t })),
    energy: state.energy.districts.map((d) => ({
      ...base(d.district), demandKwh: d.demandKw, solarKwh: d.solarKw,
      renewableKwh: Number((d.demandKw * state.energy.renewableRatio).toFixed(1)),
      emissionsKg: Number((d.demandKw * (1 - state.energy.renewableRatio) * 0.32).toFixed(1)),
    })),
    environment: state.environment.map(({ district, ...e }) => ({ ...base(district), ...e })),
  };
}

const insert = (model, rows) => rows.length && model.insertMany(rows, { ordered: false }).catch((error) => {
  if (error.code !== 11000 && !error.writeErrors?.every((e) => (e.err?.code ?? e.code) === 11000)) throw error; // another worker already wrote it
});

export async function backfillRecords(now = new Date(), days = HISTORY_DAYS) {
  const city = twin.require();
  const end = Math.floor(now.getTime() / HOUR) * HOUR;
  const last = await TrafficRecord.findOne({ city: city._id }).sort({ at: -1 }).lean();
  let at = Math.max(end - days * 24 * HOUR, last ? last.at.getTime() + HOUR : 0);
  const batch = { traffic: [], energy: [], environment: [] };
  let hours = 0;
  for (; at <= end; at += HOUR, hours++) {
    const rows = hourlyRecords(city, new Date(at));
    for (const key of Object.keys(batch)) batch[key].push(...rows[key]);
  }
  await insert(EnergyRecord, batch.energy);
  await insert(EnvironmentRecord, batch.environment);
  await insert(TrafficRecord, batch.traffic); // last, because it marks how far the backfill got
  return hours;
}

const readingRows = (city, state) => city.sensors.flatMap((s) => {
  const value = sensorValue(city, s, state);
  return value === null ? [] : [{ at: state.at, meta: { sensor: s.code, type: s.type, district: s.district }, value }];
});

export const recordReadings = (state = twin.now()) => SensorReading.insertMany(readingRows(twin.require(), state));

export async function backfillReadings(now = new Date(), hours = READING_HOURS) {
  const city = twin.require();
  const last = await SensorReading.findOne().sort({ at: -1 }).lean();
  let at = Math.max(now.getTime() - hours * HOUR, last ? last.at.getTime() + READING_STEP : 0);
  let rows = [];
  let count = 0;
  for (; at < now.getTime(); at += READING_STEP) {
    rows.push(...readingRows(city, cityState(city, new Date(at))));
    if (rows.length > 5000) {
      count += rows.length;
      await SensorReading.insertMany(rows);
      rows = [];
    }
  }
  if (rows.length) await SensorReading.insertMany(rows);
  return count + rows.length;
}
