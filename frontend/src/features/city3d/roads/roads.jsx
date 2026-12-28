import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, CylinderGeometry, MeshStandardMaterial, PlaneGeometry } from 'three';
import { useDisposable } from '../hooks/use-instances.js';
import { picker } from '../interactions/picking.js';
import { createRoadMaterial } from '../materials/road.js';
import { extend, useUniforms } from '../materials/uniforms.js';
import { Instances } from '../scene/instances.jsx';
import { instanceAttribute, writeMatrices } from '../utils/instances.js';
import { assemble, boxAt, unitBox } from '../utils/shapes.js';

const color = new Color();
const STATUS = { open: 0, restricted: 1, closed: 2 };
export const roadItem = (r, y) => ({ x: (r.a.x + r.b.x) / 2, z: (r.a.z + r.b.z) / 2, y, w: 1, h: 1, d: 1, rotation: Math.atan2(r.b.x - r.a.x, r.b.z - r.a.z) });

export function Roads({ roads, intersections, assets, overlay, selected, hovered, shadows, onPick, onHover }) {
  const mesh = useRef();
  const uniforms = useUniforms();
  const count = roads.length;
  const geometry = useDisposable(() => {
    const radius = Object.fromEntries(intersections.map((i) => [i.code, i.radius]));
    const dark = new Set(assets.filter((a) => a.type === 'streetlight' && a.status !== 'operational').map((a) => a.road));
    const g = new PlaneGeometry(1, 1).rotateX(-Math.PI / 2);
    instanceAttribute(g, 'aRoad', 4, count, (i) => { const r = roads[i]; return [Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z), r.width, r.lanes, dark.has(r.code) ? 0 : 1]; });
    instanceAttribute(g, 'aTrim', 2, count, (i) => [(radius[roads[i].from] ?? 8) + 1, (radius[roads[i].to] ?? 8) + 1]);
    instanceAttribute(g, 'aOverlay', 4, count);
    instanceAttribute(g, 'aState', 2, count);
    return g;
  }, [roads, intersections, assets, count]);
  const material = useDisposable(() => createRoadMaterial(uniforms), [uniforms]);
  useLayoutEffect(() => writeMatrices(mesh.current, roads.map((r) => ({ ...roadItem(r, r.kind === 'local' ? 0.12 : 0.16), w: r.width, d: Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z) }))), [roads, geometry]);
  useLayoutEffect(() => {
    const { aOverlay, aState } = geometry.attributes;
    roads.forEach((r, i) => {
      const value = overlay?.[r.code];
      if (value) { color.set(value); aOverlay.setXYZW(i, color.r, color.g, color.b, overlay.strength ?? 1); } else aOverlay.setXYZW(i, 0, 0, 0, 0);
      aState.setXY(i, r.code === selected ? 1 : r.code === hovered ? 0.5 : 0, STATUS[r.status] ?? 0);
    });
    aOverlay.needsUpdate = true;
    aState.needsUpdate = true;
  }, [overlay, selected, hovered, roads, geometry]);
  return <instancedMesh key={count} ref={mesh} args={[geometry, material, count]} receiveShadow={shadows} {...picker('road', (i) => roads[i]?.code, onPick, onHover)} />;
}

export function Intersections({ intersections, selected, hovered, shadows, onPick, onHover }) {
  const mesh = useRef();
  const uniforms = useUniforms();
  const count = intersections.length;
  const geometry = useDisposable(() => new CylinderGeometry(1, 1, 1, 28), []);
  const material = useDisposable(() => extend(new MeshStandardMaterial({ roughness: 0.9 }), uniforms, { emissive: 'totalEmissiveRadiance += vec3(1.0, 0.68, 0.36) * diffuseColor.rgb * uNight * (1.0 - uAnalysis) * 0.75;' }), [uniforms]);
  useLayoutEffect(() => writeMatrices(mesh.current, intersections.map((n) => ({ x: n.x, z: n.z, y: 0.1, w: n.radius * 1.16, h: 0.2, d: n.radius * 1.16 }))), [intersections]);
  useLayoutEffect(() => {
    intersections.forEach((n, i) => mesh.current.setColorAt(i, color.set(n.code === selected ? '#00a8d8' : n.code === hovered ? '#155d78' : uniforms.uAnalysis.value > 0.5 ? '#141d2b' : '#4b4d52')));
    mesh.current.instanceColor.needsUpdate = true;
  });
  return <instancedMesh key={count} ref={mesh} args={[geometry, material, count]} receiveShadow={shadows} {...picker('intersection', (i) => intersections[i]?.code, onPick, onHover)} />;
}

export function Barriers({ roads, intersections }) {
  const items = useMemo(() => {
    const radius = Object.fromEntries(intersections.map((i) => [i.code, i.radius]));
    return roads.filter((r) => r.status === 'closed').flatMap((r) => {
      const length = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
      const [dx, dz] = [(r.b.x - r.a.x) / length, (r.b.z - r.a.z) / length];
      return [radius[r.from] + 7, length - radius[r.to] - 7].map((t) => ({ x: r.a.x + dx * t, z: r.a.z + dz * t, y: 0.2, w: r.width * 0.8, h: 1, d: 1, rotation: Math.atan2(dx, dz) }));
    });
  }, [roads, intersections]);
  const geometry = useDisposable(() => assemble([
    ...Array.from({ length: 8 }, (_, i) => ({ geometry: boxAt(0.125, 0.55, 0.3, -0.4375 + i * 0.125, 0.75, 0), color: i % 2 ? [0.9, 0.9, 0.9] : [0.9, 0.05, 0.1] })),
    ...[-0.4, 0, 0.4].map((x) => ({ geometry: boxAt(0.02, 0.8, 1.1, x, 0, 0), color: [0.2, 0.2, 0.22] })),
  ]), []);
  const material = useDisposable(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, emissive: '#ff2038', emissiveIntensity: 0.12 }), []);
  return <Instances geometry={geometry} material={material} items={items} castShadow />;
}

// Decks, piers and railings for every bridge; the main one carries towers and stay cables.
export function Bridges({ roads, shadows }) {
  const { deck, cable } = useMemo(() => {
    const out = { deck: [], cable: [] };
    for (const r of roads.filter((x) => x.isBridge)) {
      const length = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
      const rotation = Math.atan2(r.b.x - r.a.x, r.b.z - r.a.z);
      const [dx, dz] = [Math.sin(rotation), Math.cos(rotation)];
      const at = (along, across) => ({ x: r.a.x + dx * along + dz * across, z: r.a.z + dz * along - dx * across });
      out.deck.push({ ...at(length / 2, 0), y: -1.7, w: r.width + 5, h: 1.75, d: length - 20, rotation });
      for (const side of [-1, 1]) {
        out.deck.push({ ...at(length / 2, side * (r.width / 2 + 2.2)), y: 0.05, w: 0.25, h: 1.15, d: length - 20, rotation });
        out.deck.push({ ...at(length / 2, side * (r.width / 2 + 1.1)), y: 0.05, w: 2.2, h: 0.22, d: length - 20, rotation });
      }
      const main = r.name === 'Neo Bridge';
      const piers = main ? [0.32, 0.68] : [0.28, 0.5, 0.72];
      for (const t of piers) out.deck.push({ ...at(length * t, 0), y: -9, w: main ? r.width + 8 : r.width * 0.75, h: 8, d: 5, rotation });
      if (!main) continue;
      for (const t of piers) {
        for (const side of [-1, 1]) {
          const x = side * (r.width / 2 + 3.4);
          out.deck.push({ ...at(length * t, x), y: -8, w: 2.6, h: 62, d: 3.4, rotation });
          for (let i = 1; i <= 7; i++) {
            for (const way of [-1, 1]) {
              const run = i * 7.2 * way;
              if (length * t + run < 10 || length * t + run > length - 10) continue;
              const top = 52 - (7 - i) * 3;
              const reach = Math.hypot(run, top);
              out.cable.push({ ...at(length * t + run / 2, x), y: top / 2, w: 0.2, h: reach, d: 0.2, rotation, tilt: -Math.atan2(run, top) });
            }
          }
        }
        out.deck.push({ ...at(length * t, 0), y: 44, w: r.width + 7, h: 2.4, d: 2.6, rotation });
      }
    }
    return out;
  }, [roads]);
  const box = useDisposable(unitBox, []);
  const middle = useDisposable(() => unitBox().translate(0, -0.5, 0), []);
  const [concrete, steel] = useDisposable(() => [new MeshStandardMaterial({ color: '#b9bcbd', roughness: 0.75 }), new MeshStandardMaterial({ color: '#dfe5ea', roughness: 0.4, metalness: 0.4 })], []);
  return <><Instances geometry={box} material={concrete} items={deck} castShadow={shadows} receiveShadow={shadows} /><Instances geometry={middle} material={steel} items={cable} /></>;
}
