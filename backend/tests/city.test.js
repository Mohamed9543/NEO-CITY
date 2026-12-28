import { describe, expect, it } from 'vitest';
import { DISTRICTS, generateCity } from '../src/city/generator.js';
import { aqiFromPm25, cityState, indexCity } from '../src/city/model.js';

const raw = generateCity('neo-city-1');
const make = (change = () => {}) => { const city = { ...structuredClone(raw), utcOffsetMinutes: 60 }; change(city); return indexCity(city); };
const at = (hour) => new Date(Date.UTC(2026, 2, 11, hour - 1)); // a Wednesday
const noon = at(12);

describe('city generator', () => {
  it('is reproducible and meets the dataset targets', () => {
    expect(generateCity('neo-city-1')).toEqual(raw);
    expect(generateCity('other').buildings).not.toEqual(raw.buildings);
    expect(raw.districts).toHaveLength(6);
    expect(raw.buildings.length).toBeGreaterThan(200);
    expect(raw.roads.length).toBeGreaterThan(50);
    expect(raw.sensors.length).toBeGreaterThan(100);
  });
  it('keeps codes unique, references valid and every district populated', () => {
    for (const list of [raw.buildings, raw.roads, raw.intersections, raw.sensors, raw.assets, raw.blocks]) expect(new Set(list.map((x) => x.code)).size).toBe(list.length);
    const nodes = new Set(raw.intersections.map((i) => i.code));
    expect(raw.roads.every((r) => nodes.has(r.from) && nodes.has(r.to))).toBe(true);
    for (const { code } of DISTRICTS) expect(raw.buildings.some((b) => b.district === code)).toBe(true);
  });
  it('places no building on a road or on another building', () => {
    const clear = (b, r) => {
      const [dx, dz] = [r.b.x - r.a.x, r.b.z - r.a.z];
      const t = Math.min(1, Math.max(0, ((b.x - r.a.x) * dx + (b.z - r.a.z) * dz) / (dx * dx + dz * dz)));
      return Math.hypot(r.a.x + t * dx - b.x, r.a.z + t * dz - b.z) >= Math.min(b.width, b.depth) / 2 + r.width / 2;
    };
    expect(raw.buildings.filter((b) => raw.roads.some((r) => !clear(b, r))).map((b) => b.code)).toEqual([]);
    const overlaps = raw.buildings.filter((a, i) => raw.buildings.slice(i + 1).some((b) => Math.hypot(a.x - b.x, a.z - b.z) < (Math.min(a.width, a.depth) + Math.min(b.width, b.depth)) / 2 - 0.5));
    expect(overlaps.map((b) => b.code)).toEqual([]);
  });
});

describe('telemetry model', () => {
  it('is a pure function of time', () => expect(cityState(make(), noon)).toEqual(cityState(make(), noon)));
  it('is busier at the peak than at night', () => {
    const [night, peak] = [3, 8].map((h) => cityState(make(), at(h)).traffic);
    expect(peak.activeVehicles).toBeGreaterThan(night.activeVehicles * 3);
    expect(peak.averageSpeed).toBeLessThan(night.averageSpeed);
  });
  it('sends traffic around a closed road', () => {
    const open = cityState(make(), at(8));
    const closed = cityState(make((c) => { c.roads.find((r) => r.isBridge).status = 'closed'; }), at(8));
    const bridge = raw.roads.find((r) => r.isBridge);
    const near = raw.roads.filter((r) => r !== bridge && [r.from, r.to].some((n) => n === bridge.from || n === bridge.to));
    const volume = (s) => near.reduce((sum, r) => sum + s.roadByCode[r.code].volume, 0);
    expect(closed.roadByCode[bridge.code].volume).toBe(0);
    expect(volume(closed)).toBeGreaterThan(volume(open));
  });
  it('lowers emissions when traffic falls, and demand when efficiency rises', () => {
    const base = cityState(make(), noon);
    const quiet = cityState(make((c) => c.roads.forEach((r) => { r.loadFactor *= 0.3; })), noon);
    expect(quiet.environmentByDistrict.DT.pm25).toBeLessThan(base.environmentByDistrict.DT.pm25);
    const efficient = cityState(make((c) => c.buildings.forEach((b) => { b.efficiency *= 1.2; })), noon);
    expect(efficient.energy.demandKw).toBeLessThan(base.energy.demandKw);
    const solar = cityState(make((c) => c.buildings.forEach((b) => { b.solarKw += 100; })), noon);
    expect(solar.energy.renewableRatio).toBeGreaterThan(base.energy.renewableRatio);
  });
  it('follows the published AQI breakpoints', () => expect([0, 9, 35.4, 55.4, 125.4].map(aqiFromPm25)).toEqual([0, 50, 100, 150, 200]));
});
