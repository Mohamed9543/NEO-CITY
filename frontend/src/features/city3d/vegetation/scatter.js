import { blockPoint, distanceToRoad, insideBuilding, riverZ } from '../utils/plan.js';
import { seeded } from '../utils/random.js';

const GROUND_TREES = { garden: 26, campus: 22, plaza: 14, parking: 14, park: 150, yard: 5 };

// Where trees and benches stand. density 0..1 scales the count for the graphics setting.
export function scatterVegetation(city, density) {
  const random = seeded(city.seed);
  const trees = [];
  const benches = [];
  const nearRoad = (x, z, margin) => city.roads.some((r) => distanceToRoad(r, x, z) < r.width / 2 + margin);
  const add = (x, z, size, conifer = random() < 0.16) => trees.push({ x, z, y: 0.35, size, conifer, tint: random(), turn: random() * 6.28 });

  for (const block of city.blocks) {
    const near = city.buildings.filter((b) => b.block === block.code);
    const green = block.district === 'GR' ? 2 : 1;
    for (let i = 0; i < GROUND_TREES[block.ground] * density * green; i++) {
      const [x, z] = blockPoint(block, (random() - 0.5) * block.width * 0.97, (random() - 0.5) * block.depth * 0.95);
      if (!insideBuilding(near, x, z, 2.6)) add(x, z, 0.75 + random() * 0.65);
    }
    // A regular row along each pavement.
    const [halfW, halfD] = [block.width / 2 + 3, block.depth / 2 + 3];
    const gap = 13 / Math.max(0.35, density);
    for (const [length, at] of [[halfW * 2, (t, s) => [t, s * halfD]], [halfD * 2, (t, s) => [s * halfW, t]]]) {
      for (const side of [-1, 1]) for (let t = -length / 2 + 9; t < length / 2 - 8; t += gap) { const [x, z] = blockPoint(block, ...at(t, side)); if (block.district !== 'IN' || random() < 0.4) add(x, z, 0.62 + random() * 0.18, false); }
    }
    if (['plaza', 'park', 'campus'].includes(block.ground)) {
      for (let i = 0; i < 9; i++) { const u = (random() - 0.5) * block.width * 0.9; const v = (random() > 0.5 ? 1 : -1) * (block.depth / 2 - 3); const [x, z] = blockPoint(block, u, v); if (!insideBuilding(near, x, z, 1.5)) benches.push({ x, z, turn: -block.angle + (v > 0 ? 0 : Math.PI) }); }
    }
  }
  // Riverside avenues, then woods outside the city.
  const { minX, maxX, minZ, maxZ } = city.bounds;
  for (let x = minX - 500; x < maxX + 500; x += 11 / Math.max(0.35, density)) {
    for (const side of [-1, 1]) { const z = riverZ(city.river, x) + side * (city.river.width / 2 + 7 + random() * 4); if (!nearRoad(x, z, 5) && !insideBuilding(city.buildings, x, z, 3)) add(x, z, 0.7 + random() * 0.5, false); }
  }
  for (let c = 0; c < 46 * density; c++) {
    const [cx, cz] = [minX - 900 + random() * (maxX - minX + 1800), minZ - 900 + random() * (maxZ - minZ + 1800)];
    for (let i = 0; i < 26; i++) {
      const [x, z] = [cx + (random() + random() - 1) * 120, cz + (random() + random() - 1) * 120];
      const outside = x < minX - 45 || x > maxX + 45 || z < minZ - 45 || z > maxZ + 90;
      if (outside && Math.abs(z - riverZ(city.river, x)) > city.river.width / 2 + 12) add(x, z, 0.9 + random() * 0.8, random() < 0.45);
    }
  }
  return { trees, benches };
}
