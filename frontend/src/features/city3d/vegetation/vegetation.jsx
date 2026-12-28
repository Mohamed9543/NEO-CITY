import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { Color, ConeGeometry, IcosahedronGeometry, MeshStandardMaterial, Vector3 } from 'three';
import { mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { useDisposable } from '../hooks/use-instances.js';
import { extend, useUniforms } from '../materials/uniforms.js';
import { Instances } from '../scene/instances.jsx';
import { hillHeight } from '../utils/plan.js';
import { assemble, boxAt, cylinderAt } from '../utils/shapes.js';
import { scatterVegetation } from './scatter.js';

const TRUNK = [0.09, 0.055, 0.035];
const CHUNK = 340;
const LEAVES = ['#5c7a35', '#4c6e30', '#6d8540', '#3f6330', '#7c8a42', '#86803a'];
const NEEDLES = ['#2f4f33', '#28452f', '#3a5a38'];
const tint = new Color();

// A lumpy crown. Lower detail is used for trees far from the camera.
function crown(detail) {
  const g = mergeVertices(new IcosahedronGeometry(1, detail).deleteAttribute('uv').deleteAttribute('normal'));
  const { position } = g.attributes;
  const v = new Vector3();
  for (let i = 0; i < position.count; i++) {
    v.fromBufferAttribute(position, i);
    const lump = 1 + 0.16 * Math.sin(v.x * 5.1 + v.y * 3.3) + 0.12 * Math.sin(v.z * 6.3 - v.y * 4.1);
    position.setXYZ(i, v.x * lump * 2.5, 5.4 + v.y * lump * 2.7, v.z * lump * 2.5);
  }
  g.computeVertexNormals();
  return g;
}
const treeShapes = (detail) => ({
  leaf: assemble([{ geometry: crown(detail), color: [1, 1, 1] }, ...(detail ? [{ geometry: cylinderAt(0.24, 3.4, 0, 0, 0, 5, 0.16), color: TRUNK }] : [])]),
  needle: assemble([
    { geometry: new ConeGeometry(2, 4.6, detail ? 8 : 5).translate(0, 4, 0), color: [0.85, 0.85, 0.85] }, { geometry: new ConeGeometry(1.45, 3.8, detail ? 8 : 5).translate(0, 6.7, 0), color: [1, 1, 1] },
    ...(detail ? [{ geometry: cylinderAt(0.22, 2, 0, 0, 0, 5), color: TRUNK }] : []),
  ]),
});

function Chunk({ items, center, near, far, material, shadows }) {
  const groups = [useRef(), useRef()];
  const [leaves, needles] = useMemo(() => [items.filter((t) => !t.conifer), items.filter((t) => t.conifer)], [items]);
  // Level of detail per neighbourhood: full crowns close by, simple ones beyond 420 m.
  useFrame(({ camera }) => {
    const close = camera.position.distanceTo(center) < 420 + CHUNK / 2;
    groups[0].current.visible = close;
    groups[1].current.visible = !close;
  });
  const shade = (t) => tint.set((t.conifer ? NEEDLES : LEAVES)[Math.floor(t.tint * (t.conifer ? NEEDLES : LEAVES).length)]);
  return [near, far].map((shapes, i) => (
    <group key={shapes === near ? 'near' : 'far'} ref={groups[i]}>
      <Instances geometry={shapes.leaf} material={material} items={leaves} colors={shade} castShadow={shadows} receiveShadow={shadows && i === 0} />
      <Instances geometry={shapes.needle} material={material} items={needles} colors={shade} castShadow={shadows} />
    </group>
  ));
}

export function Vegetation({ city, density, shadows }) {
  const uniforms = useUniforms();
  const { chunks, benches } = useMemo(() => {
    const { trees, benches: seats } = scatterVegetation(city, density);
    const cells = new Map();
    for (const t of trees) {
      const key = `${Math.floor(t.x / CHUNK)}:${Math.floor(t.z / CHUNK)}`;
      if (!cells.has(key)) cells.set(key, []);
      cells.get(key).push({ ...t, y: t.y + hillHeight(city.bounds, t.x, t.z), w: t.size, h: t.size * (0.86 + t.tint * 0.34), d: t.size, rotation: t.turn });
    }
    return { chunks: [...cells].map(([key, items]) => { const [i, j] = key.split(':').map(Number); return { key, items, center: new Vector3((i + 0.5) * CHUNK, 0, (j + 0.5) * CHUNK) }; }), benches: seats.map((b) => ({ ...b, y: 0.42, rotation: b.turn })) };
  }, [city, density]);
  const [near, far] = useMemo(() => [treeShapes(1), treeShapes(0)], []);
  useDisposable(() => [near.leaf, near.needle, far.leaf, far.needle], [near, far]);
  const material = useDisposable(() => extend(new MeshStandardMaterial({ vertexColors: true, roughness: 0.95 }), uniforms, {
    vertexHead: 'uniform float uTime, uWind; varying float vCrown;',
    vertex: 'vCrown = position.y; { float sway = max(0.0, position.y - 2.5) * 0.012 * (0.4 + uWind); vec3 at = instanceMatrix[3].xyz; transformed.x += sin(uTime * 1.3 + at.x * 0.07 + at.z * 0.03) * sway; transformed.z += cos(uTime * 1.1 + at.z * 0.06) * sway; }',
    fragmentHead: 'varying float vCrown;',
    color: 'diffuseColor.rgb *= 0.62 + 0.5 * smoothstep(2.0, 8.0, vCrown); diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.03, 0.09, 0.08), uAnalysis);',
  }), [uniforms]);
  const bench = useDisposable(() => assemble([{ geometry: boxAt(2, 0.1, 0.5, 0, 0.42, 0), color: [0.3, 0.18, 0.1] }, { geometry: boxAt(2, 0.42, 0.08, 0, 0.56, -0.24), color: [0.3, 0.18, 0.1] }, { geometry: boxAt(0.1, 0.42, 0.5, -0.85, 0, 0), color: [0.1, 0.1, 0.11] }, { geometry: boxAt(0.1, 0.42, 0.5, 0.85, 0, 0), color: [0.1, 0.1, 0.11] }]), []);
  const wood = useDisposable(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), []);
  return (
    <>
      {chunks.map(({ key, ...chunk }) => <Chunk key={key} {...chunk} near={near} far={far} material={material} shadows={shadows} />)}
      <Instances geometry={bench} material={wood} items={benches} />
    </>
  );
}
