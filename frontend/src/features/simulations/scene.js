// Turns one result frame of any engine into props for the city view, plus the legend that explains the colours.
import { congestionColor, rampColor } from '@/lib/domain.js';
import { energyPaint } from '@/features/city3d/layers/overlays.js';

export const DENSITY_HIGH = 3; // people per m²: movement has almost stopped
const FLOORS_HIGH = 12;
const BASE = { buildings: true, roads: true, green: true };
const zip = (codes, values, read) => Object.fromEntries(codes.map((code, i) => [code, read(values[i], i)]));

export const fieldHigh = (frames) => Math.max(30, frames.reduce((m, f) => f.field.reduce((a, b) => Math.max(a, b), m), 0));

export function sceneOf(city, type, frames, index, high) {
  const first = frames[0];
  const frame = frames[index];
  if (!frame) return { layers: BASE };
  if (type === 'traffic') {
    const codes = first.keys.roads;
    return {
      layers: { ...BASE, traffic: true }, legend: 'congestion',
      paint: { roads: Object.assign(zip(codes, frame.roads, congestionColor), { strength: 1 }) },
      states: zip(codes, frame.roads, (congestion, i) => ({ congestion, speed: frame.speeds[i], vehicles: frame.vehicles[i], volume: frame.vehicles[i] * 60 })),
    };
  }
  if (type === 'energy') {
    const energy = energyPaint(city, zip(first.keys.buildings, frame.buildings, (kw) => [kw]), 1);
    return { layers: { ...BASE, energy: true }, legend: 'energy', high: energy.high, paint: { buildings: energy.colors } };
  }
  if (type === 'pollution') return { layers: BASE, legend: 'pollution', high, field: { ...first.grid, values: frame.field, low: 0, high, strength: 1 } };
  if (type === 'urban_growth') {
    const floors = zip(first.keys.buildings, frame.floors, (f) => f);
    const before = Object.fromEntries(city.buildings.map((b) => [b.code, b.floors]));
    const grown = Object.entries(floors).filter(([code, f]) => f > before[code]).map(([code, f]) => [code, rampColor('water', 0.35 + (0.65 * (f - before[code])) / FLOORS_HIGH)]);
    return { layers: BASE, legend: 'growth', high: FLOORS_HIGH, floors, paint: { buildings: Object.assign(Object.fromEntries(grown), { strength: 1 }) } };
  }
  return {
    layers: BASE, legend: 'density', high: DENSITY_HIGH, zone: first.zone,
    paint: { roads: Object.assign(zip(first.keys.roads, frame.density, (d) => congestionColor(d < 0 ? -1 : (d / DENSITY_HIGH) * 0.75)), { strength: 1 }) },
  };
}
