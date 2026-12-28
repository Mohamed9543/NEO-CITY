// Aggregates hourly district records into chart-ready series. Shared by analytics, reports and NEO AI.
import { EnergyRecord, EnvironmentRecord, TrafficRecord } from '../cities/city.models.js';
import { twin } from '../../services/twin.js';
import { badRequest } from '../../utils/errors.js';

const avg = (f) => ({ $avg: `$${f}` });
const sum = (f) => ({ $sum: `$${f}` });
// Weighted averages keep busy districts from being drowned out by quiet ones.
const DOMAINS = {
  traffic: {
    model: TrafficRecord,
    group: { vehicles: sum('vehicles'), volume: sum('volume'), speedWeighted: { $sum: { $multiply: ['$averageSpeed', '$volume'] } }, congestionWeighted: { $sum: { $multiply: ['$congestion', '$volume'] } } },
    project: {
      vehicles: { $round: [{ $divide: ['$vehicles', '$hours'] }, 0] }, volume: { $round: [{ $divide: ['$volume', '$hours'] }, 0] },
      averageSpeed: { $round: [{ $divide: ['$speedWeighted', { $max: ['$volume', 1] }] }, 1] }, congestion: { $round: [{ $divide: ['$congestionWeighted', { $max: ['$volume', 1] }] }, 3] },
    },
  },
  energy: {
    model: EnergyRecord,
    group: { demandKwh: sum('demandKwh'), solarKwh: sum('solarKwh'), renewableKwh: sum('renewableKwh'), emissionsKg: sum('emissionsKg') },
    project: { ...Object.fromEntries(['demandKwh', 'solarKwh', 'renewableKwh', 'emissionsKg'].map((k) => [k, { $round: [`$${k}`, 0] }])), renewableRatio: { $round: [{ $divide: ['$renewableKwh', { $max: ['$demandKwh', 1] }] }, 3] } },
  },
  environment: {
    model: EnvironmentRecord,
    group: Object.fromEntries(['aqi', 'pm25', 'pm10', 'co2', 'noise', 'temperature', 'humidity'].map((k) => [k, avg(k)])),
    project: Object.fromEntries(['aqi', 'pm25', 'pm10', 'co2', 'noise', 'temperature', 'humidity'].map((k) => [k, { $round: [`$${k}`, 1] }])),
  },
};

export function resolvePeriod({ from, to, district }, defaultDays = 7) {
  const end = to ?? new Date();
  const start = from ?? new Date(end.getTime() - defaultDays * 864e5);
  if (start >= end) throw badRequest('The start date must be before the end date.');
  if (end - start > 120 * 864e5) throw badRequest('Choose a period of 120 days or less.');
  return { from: start, to: end, district };
}

async function aggregate(domain, { from, to, district }, groupId) {
  const { model, group, project } = DOMAINS[domain];
  return model.aggregate([
    { $match: { city: twin.require()._id, at: { $gte: from, $lte: to }, ...(district && { district }) } },
    { $group: { _id: groupId, hourSet: { $addToSet: '$at' }, ...group } },
    { $set: { hours: { $size: '$hourSet' } } },
    { $sort: { _id: 1 } },
    { $project: { _id: 0, key: '$_id', ...project } },
  ]);
}

export async function series(domain, period) {
  const hours = (period.to - period.from) / 3600e3;
  const unit = hours <= 24 * 8 ? 'hour' : 'day';
  const rows = await aggregate(domain, period, { $dateTrunc: { date: '$at', unit } });
  return { unit, points: rows.map(({ key, ...values }) => ({ at: key, ...values })) };
}
export const byDistrict = async (domain, period) => (await aggregate(domain, period, '$district')).map(({ key, ...values }) => ({ district: key, ...values }));
export const totals = async (domain, period) => {
  const [row] = await aggregate(domain, period, null);
  if (!row) return null;
  const { key, ...values } = row;
  return values;
};

export async function analyse(domain, input) {
  const period = resolvePeriod(input);
  const length = period.to - period.from;
  // Shifted by whole days, so that each hour is compared with the same hour of the day.
  const shift = Math.ceil(length / 864e5) * 864e5;
  const previousPeriod = { ...period, from: new Date(period.from - shift), to: new Date(period.to - shift) };
  const [current, districts, total, previousTotal, previous] = await Promise.all([
    series(domain, period), byDistrict(domain, period), totals(domain, period), totals(domain, previousPeriod),
    input.compare === 'previous' ? series(domain, previousPeriod) : null,
  ]);
  return { synthetic: true, domain, period, unit: current.unit, points: current.points, previous: previous?.points ?? null, districts, totals: total, previousTotals: previousTotal };
}
