import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { buildingForm } from '@/features/city3d/buildings/forms.js';
import { palette, sunAt, sunsetHour } from '@/features/city3d/lighting/sun.js';
import { insideBuilding } from '@/features/city3d/utils/plan.js';
import { scatterVegetation } from '@/features/city3d/vegetation/scatter.js';
import { signalPhase, TrafficSim } from '@/features/city3d/vehicles/traffic-sim.js';

const city = JSON.parse(readFileSync('public/hero-city.json', 'utf8'));
const states = Object.fromEntries(city.roads.map((r) => [r.code, { vehicles: 4, speed: 40, volume: 900 }]));

describe('building forms', () => {
  it('gives every building finite, positive parts that start at the ground', () => {
    for (const b of city.buildings) {
      const { parts } = buildingForm(b);
      expect(parts.length, b.form).toBeGreaterThan(0);
      for (const p of parts) for (const v of [p.w, p.h, p.d]) expect(v > 0 && Number.isFinite(v), `${b.code} ${b.form}`).toBe(true);
      expect(parts.some((p) => p.y === 0)).toBe(true);
    }
  });
});

describe('sun', () => {
  it('rises in the east, stands in the south at noon and sets in the west', () => {
    expect(sunAt(8).direction.x).toBeGreaterThan(0.3);
    expect(sunAt(12.4).direction.z).toBeGreaterThan(0.2);
    expect(sunAt(17).direction.x).toBeLessThan(-0.3);
    expect(sunAt(0).elevation).toBeLessThan(-10);
    expect(sunAt(12.4, 172).elevation).toBeGreaterThan(sunAt(12.4, 355).elevation + 40);
    expect(sunsetHour(172)).toBeGreaterThan(sunsetHour(355) + 1);
  });
  it('is dark at night and bright by day', () => {
    expect(palette(-20).night).toBe(1);
    expect(palette(40).night).toBe(0);
    expect(palette(40).sunIntensity).toBeGreaterThan(palette(-20).sunIntensity * 4);
  });
});

describe('vegetation', () => {
  it('keeps trees out of buildings and thins out on lower settings', () => {
    const { trees } = scatterVegetation(city, 1);
    expect(trees.length).toBeGreaterThan(1500);
    expect(trees.filter((t) => insideBuilding(city.buildings, t.x, t.z)).length / trees.length).toBeLessThan(0.01);
    expect(scatterVegetation(city, 0.3).trees.length).toBeLessThan(trees.length * 0.6);
  });
});

describe('traffic animation', () => {
  const run = (sim, seconds) => { for (let t = 0; t < seconds; t += 0.05) sim.step(0.05, t); };
  it('shows the modelled number of vehicles, within the capacity', () => {
    const sim = new TrafficSim(city, { capacity: 300 });
    sim.setStates(states);
    sim.fill();
    expect(sim.wanted).toBe(300);
    expect(sim.vehicles.length).toBeGreaterThan(270);
    expect(sim.scale).toBeCloseTo(300 / (city.roads.length * 4), 2);
  });
  it('never lets vehicles overlap in a lane, and keeps them moving', () => {
    const sim = new TrafficSim(city, { capacity: 400 });
    sim.setStates(states);
    sim.fill();
    const before = sim.vehicles.map((v) => [v, v.lane]);
    run(sim, 60);
    for (const { lanes } of sim.roads.values()) for (const { queue } of lanes) for (let i = 1; i < queue.length; i++) expect(queue[i - 1].s - queue[i - 1].length).toBeGreaterThan(queue[i].s - 0.6);
    expect(before.filter(([v, lane]) => v.lane !== lane).length / before.length).toBeGreaterThan(0.6);
    expect(sim.vehicles.every((v) => Number.isFinite(v.x + v.z + v.heading))).toBe(true);
  });
  it('sends nobody into a closed road', () => {
    const sim = new TrafficSim(city, { capacity: 400 });
    sim.setStates(states);
    sim.fill();
    const bridge = city.roads.find((r) => r.isBridge).code;
    sim.setInfrastructure({ intersections: city.intersections, roads: city.roads.map((r) => (r.code === bridge ? { ...r, status: 'closed' } : r)) });
    sim.setStates(states);
    run(sim, 120);
    expect(sim.roads.get(bridge).count).toBe(0);
  });
  it('gives crossing directions green in turn', () => {
    const node = { signalized: true, status: 'operational', cycleSeconds: 80, greenShare: 0.5, offset: 0 };
    expect([1, 38, 45, 78].map((t) => signalPhase(node, t))).toEqual(['x', 'x-amber', 'z', 'z-amber']);
    expect(signalPhase({ ...node, status: 'offline' }, 1)).toBe('off');
  });
});
