// Plan geometry shared by the scatterers: x is east, z is south, in metres.
export function distanceToRoad(road, x, z) {
  const dx = road.b.x - road.a.x;
  const dz = road.b.z - road.a.z;
  const t = Math.min(1, Math.max(0, ((x - road.a.x) * dx + (z - road.a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(road.a.x + t * dx - x, road.a.z + t * dz - z);
}
// Rotates a block-local offset into the city. Blocks store the angle of their long side.
export const blockPoint = (block, u, v) => {
  const [c, s] = [Math.cos(block.angle), Math.sin(block.angle)];
  return [block.x + u * c - v * s, block.z + u * s + v * c];
};
export function insideBuilding(buildings, x, z, margin = 0) {
  return buildings.some((b) => {
    const [dx, dz] = [x - b.x, z - b.z];
    const [c, s] = [Math.cos(b.rotation), Math.sin(b.rotation)];
    return Math.abs(dx * c - dz * s) < b.width / 2 + margin && Math.abs(dx * s + dz * c) < b.depth / 2 + margin;
  });
}
export function riverZ(river, x) {
  const { path } = river;
  if (x <= path[0][0]) return path[0][1];
  const i = path.findIndex((p) => p[0] >= x);
  if (i === -1) return path.at(-1)[1];
  const [a, b] = [path[i - 1], path[i]];
  return a[1] + ((b[1] - a[1]) * (x - a[0])) / (b[0] - a[0]);
}
// Flat inside the city, gentle hills beyond it.
export function hillHeight(bounds, x, z) {
  const [cx, cz] = [(bounds.minX + bounds.maxX) / 2, (bounds.minZ + bounds.maxZ) / 2];
  const away = Math.hypot(Math.max(0, Math.abs(x - cx) - (bounds.maxX - bounds.minX) / 2 - 380), Math.max(0, Math.abs(z - cz) - (bounds.maxZ - bounds.minZ) / 2 - 380));
  const rise = Math.min(1, away / 2200) ** 1.4;
  return rise * (170 + 95 * Math.sin(x * 0.0021 + z * 0.0009) + 70 * Math.sin(z * 0.0031 - x * 0.0013) + 34 * Math.sin(x * 0.0083) * Math.cos(z * 0.0071));
}
