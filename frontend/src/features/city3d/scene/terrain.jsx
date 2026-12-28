import { useMemo } from 'react';
import { BufferAttribute, BufferGeometry, ExtrudeGeometry, MeshStandardMaterial, PlaneGeometry, Shape } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useDisposable } from '../hooks/use-instances.js';
import { createBlockMaterial, createTerrainMaterial, GROUND_KIND } from '../materials/ground.js';
import { useUniforms } from '../materials/uniforms.js';
import { createWaterMaterial } from '../materials/water.js';
import { hillHeight } from '../utils/plan.js';

const REACH = 5200;
export const WATER_LEVEL = -4.2;

// A strip of land between the river bank and the horizon, on one side of the river. It rises into hills away from the city.
function landGeometry(city, side) {
  const { path, width } = city.river;
  const bank = [[-REACH, path[0][1]], ...path, [REACH, path.at(-1)[1]]];
  const rows = [0, 260, 520, 800, 1100, 1450, 1850, 2300, 2900, 3700, REACH];
  const positions = [];
  const index = [];
  bank.forEach(([x, z]) => rows.forEach((r) => { const pz = z + side * (width / 2 + r); positions.push(x, hillHeight(city.bounds, x, pz), pz); }));
  for (let i = 0; i < bank.length - 1; i++) {
    for (let j = 0; j < rows.length - 1; j++) {
      const [a, b] = [i * rows.length + j, (i + 1) * rows.length + j];
      index.push(...(side > 0 ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1]));
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setIndex(index);
  geometry.computeVertexNormals();
  return geometry;
}
// Embankment: a wall down to the water and a pale coping along the top.
function bankGeometry(city) {
  const { path, width } = city.river;
  const parts = [];
  for (const side of [-1, 1]) {
    const profile = [[width / 2 - 1.5, -9], [width / 2 - 1.5, 0.9], [width / 2 + 1.2, 0.9], [width / 2 + 1.2, 0]];
    const positions = path.flatMap(([x, z]) => profile.flatMap(([d, y]) => [x, y, z + side * d]));
    const index = [];
    for (let i = 0; i < path.length - 1; i++) for (let j = 0; j < 3; j++) { const [a, b] = [i * 4 + j, (i + 1) * 4 + j]; index.push(...(side < 0 ? [a, a + 1, b, b, a + 1, b + 1] : [a, b, a + 1, b, b + 1, a + 1])); }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
    g.setIndex(index);
    parts.push(g);
  }
  const flat = mergeGeometries(parts).toNonIndexed();
  parts.forEach((g) => g.dispose());
  flat.computeVertexNormals();
  return flat;
}

const roundedRect = (w, d, r) => {
  const s = new Shape();
  const [x, y] = [w / 2, d / 2];
  s.moveTo(-x + r, -y).lineTo(x - r, -y).absarc(x - r, -y + r, r, -Math.PI / 2, 0).lineTo(x, y - r).absarc(x - r, y - r, r, 0, Math.PI / 2).lineTo(-x + r, y).absarc(-x + r, y - r, r, Math.PI / 2, Math.PI).lineTo(-x, -y + r).absarc(-x + r, -y + r, r, Math.PI, Math.PI * 1.5);
  return s;
};
function blocksGeometry(city) {
  const layers = city.blocks.flatMap((block) => [[5, 0.32, 7, GROUND_KIND.pavement], [0, 0.4, 3, GROUND_KIND[block.ground] ?? 0]].map(([pad, height, radius, kind]) => {
    const g = new ExtrudeGeometry(roundedRect(block.width + pad * 2, block.depth + pad * 2, radius), { depth: height, bevelEnabled: false, curveSegments: 4 }).rotateX(-Math.PI / 2);
    g.deleteAttribute('uv');
    const { position } = g.attributes;
    const ground = new Float32Array(position.count * 3);
    for (let i = 0; i < position.count; i++) ground.set([position.getX(i), position.getZ(i), kind], i * 3);
    g.setAttribute('aGround', new BufferAttribute(ground, 3));
    return g.rotateY(-block.angle).translate(block.x, 0, block.z);
  }));
  const merged = mergeGeometries(layers);
  layers.forEach((g) => g.dispose());
  return merged;
}

export function Terrain({ city, shadows }) {
  const uniforms = useUniforms();
  const land = useDisposable(() => [landGeometry(city, -1), landGeometry(city, 1)], [city.river, city.bounds]);
  const bank = useDisposable(() => bankGeometry(city), [city.river]);
  const blocks = useDisposable(() => blocksGeometry(city), [city.blocks]);
  const [terrain, block, stone] = useDisposable(() => [createTerrainMaterial(uniforms, city), createBlockMaterial(uniforms), new MeshStandardMaterial({ color: '#6d6f70', roughness: 0.92 })], [uniforms, city.river]);
  return (
    <group>
      {land.map((g) => <mesh key={g.uuid} geometry={g} material={terrain} receiveShadow={shadows} raycast={() => null} />)}
      <mesh geometry={bank} material={stone} raycast={() => null} />
      <mesh geometry={blocks} material={block} receiveShadow={shadows} raycast={() => null} />
    </group>
  );
}

export function River() {
  const uniforms = useUniforms();
  const geometry = useDisposable(() => new PlaneGeometry(REACH * 2, 760).rotateX(-Math.PI / 2), []);
  const material = useDisposable(() => createWaterMaterial(uniforms), [uniforms]);
  const position = useMemo(() => [0, WATER_LEVEL, 60], []);
  return <mesh geometry={geometry} material={material} position={position} raycast={() => null} />;
}
