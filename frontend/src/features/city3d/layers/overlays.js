import { congestionColor, rampColor } from '@/lib/domain.js';

// Turns model values into the colours painted on roads and buildings. `strength` is how far they cover the material.
export const paint = (values, ramp, scale, strength = 1) => Object.assign(Object.fromEntries(Object.entries(values).map(([code, v]) => [code, rampColor(ramp, scale(v))])), { strength });

export const roadPaint = (roads, strength) => Object.assign(Object.fromEntries(Object.entries(roads).map(([code, r]) => [code, congestionColor(r.congestion)])), { strength });

// Watts per square metre: compares buildings of any size.
export function energyPaint(city, buildings, strength) {
  const intensity = Object.fromEntries(city.buildings.filter((b) => buildings[b.code]).map((b) => [b.code, (buildings[b.code][0] * 1000) / b.grossArea]));
  const sorted = Object.values(intensity).sort((a, b) => a - b);
  const high = sorted[Math.floor(sorted.length * 0.95)] ?? 1;
  return { colors: paint(intensity, 'energy', (v) => v / high, strength), high };
}

// District values spread over a grid by distance, for the live air layer.
export function districtField(city, districts, key = 'pm25', cell = 60) {
  const { minX, maxX, minZ, maxZ } = city.bounds;
  const [x0, z0] = [minX - 180, minZ - 180];
  const [cols, rows] = [Math.ceil((maxX - minX + 360) / cell), Math.ceil((maxZ - minZ + 360) / cell)];
  const value = Object.fromEntries(districts.map((d) => [d.district, d[key]]));
  const blocks = city.blocks.filter((b) => value[b.district] !== undefined);
  const values = new Float32Array(cols * rows);
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const [x, z] = [x0 + (c + 0.5) * cell, z0 + (r + 0.5) * cell];
      let [sum, weight] = [0, 0];
      for (const b of blocks) { const w = 1 / ((x - b.x) ** 2 + (z - b.z) ** 2 + 5000) ** 1.5; sum += w * value[b.district]; weight += w; }
      values[r * cols + c] = sum / weight;
    }
  }
  const all = Object.values(value);
  return { cols, rows, cell, x0, z0, values, low: 0, high: Math.max(30, ...all) };
}
