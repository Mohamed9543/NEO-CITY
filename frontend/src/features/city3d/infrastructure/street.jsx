import { useFrame } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, MeshStandardMaterial } from 'three';
import { useDisposable } from '../hooks/use-instances.js';
import { LAMP_SPACING } from '../materials/road.js';
import { useUniforms } from '../materials/uniforms.js';
import { Instances } from '../scene/instances.jsx';
import { blockPoint, insideBuilding } from '../utils/plan.js';
import { writeMatrices } from '../utils/instances.js';
import { seeded } from '../utils/random.js';
import { assemble, boxAt, cylinderAt, unitBox } from '../utils/shapes.js';
import { signalPhase } from '../vehicles/traffic-sim.js';

const DARK = [0.09, 0.1, 0.115];

// Poles stand exactly where the road shader paints their light. Circuits that are out of order go dark.
export function Streetlights({ city, shadows }) {
  const uniforms = useUniforms();
  const items = useMemo(() => {
    const radius = Object.fromEntries(city.intersections.map((i) => [i.code, i.radius]));
    const circuits = Object.fromEntries(city.assets.filter((a) => a.type === 'streetlight').map((a) => [a.road, a]));
    return city.roads.filter((r) => circuits[r.code]).flatMap((r) => {
      const length = Math.hypot(r.b.x - r.a.x, r.b.z - r.a.z);
      const [dx, dz] = [(r.b.x - r.a.x) / length, (r.b.z - r.a.z) / length];
      const rotation = Math.atan2(dx, dz);
      const out = [];
      for (const side of [-1, 1]) {
        for (let along = side < 0 ? LAMP_SPACING : LAMP_SPACING / 2; along < length; along += LAMP_SPACING) {
          if (along < radius[r.from] + 6 || along > length - radius[r.to] - 6) continue;
          const across = side * (r.width / 2 + 0.6);
          out.push({ x: r.a.x + dx * along + dz * across, z: r.a.z + dz * along - dx * across, y: 0.2, rotation: rotation + (side > 0 ? Math.PI : 0), lit: circuits[r.code].status === 'operational' });
        }
      }
      return out;
    });
  }, [city.roads, city.intersections, city.assets]);
  const [on, off] = useMemo(() => [items.filter((i) => i.lit), items.filter((i) => !i.lit)], [items]);
  const [pole, lamp] = useDisposable(() => [assemble([{ geometry: cylinderAt(0.11, 7.6, 0, 0, 0, 6, 0.07), color: DARK }, { geometry: boxAt(1.7, 0.09, 0.1, 0.8, 7.5, 0), color: DARK }]), boxAt(0.75, 0.13, 0.32, 1.5, 7.4, 0)], []);
  const [metal, bulb] = useDisposable(() => [new MeshStandardMaterial({ vertexColors: true, roughness: 0.6, metalness: 0.4 }), new MeshStandardMaterial({ color: '#caa', emissive: '#ffb266' })], []);
  useFrame(() => { bulb.emissiveIntensity = 0.05 + 4.2 * uniforms.uNight.value * (1 - uniforms.uAnalysis.value); });
  return <><Instances geometry={pole} material={metal} items={items} castShadow={shadows} /><Instances geometry={lamp} material={bulb} items={on} /><Instances geometry={lamp} material={metal} items={off} /></>;
}

const LAMPS = { green: new Color('#22ff9a').multiplyScalar(2.6), amber: new Color('#ffb020').multiplyScalar(2.6), red: new Color('#ff2a3c').multiplyScalar(2.6), dark: new Color('#0a0c10') };
export function TrafficSignals({ sim }) {
  const uniforms = useUniforms();
  const mesh = useRef();
  const heads = useMemo(() => {
    const out = [];
    for (const { lanes } of sim.roads.values()) {
      for (const lane of lanes) {
        if (!lane.end.signalized || lane.index !== lane.entry.road.lanes - 1) continue;
        const across = lane.entry.road.width / 2 + 0.4 - ((lane.index + 0.5) * 3.3 + 0.25);
        out.push({ x: lane.x + lane.dx * (lane.length + 0.5) - lane.dz * across, z: lane.z + lane.dz * (lane.length + 0.5) + lane.dx * across, y: 0.2, rotation: Math.atan2(lane.dx, lane.dz), node: lane.end, axis: lane.axis });
      }
    }
    return out;
  }, [sim]);
  const lamps = useMemo(() => heads.map((h) => ({ x: h.x - Math.sin(h.rotation) * 0.24 + Math.cos(h.rotation) * -2.2, z: h.z - Math.cos(h.rotation) * 0.24 - Math.sin(h.rotation) * -2.2, y: 5.05, w: 0.46, h: 0.46, d: 0.14, rotation: h.rotation })), [heads]);
  const pole = useDisposable(() => assemble([{ geometry: cylinderAt(0.1, 5.8, 0, 0, 0, 6), color: DARK }, { geometry: boxAt(2.6, 0.1, 0.1, -1.2, 5.65, 0), color: DARK }, { geometry: boxAt(0.56, 1.3, 0.34, -2.2, 4.6, 0), color: [0.02, 0.02, 0.025] }]), []);
  const box = useDisposable(unitBox, []);
  const [metal, light] = useDisposable(() => [new MeshStandardMaterial({ vertexColors: true, roughness: 0.6 }), new MeshStandardMaterial({ color: '#000', emissive: '#ffffff', roughness: 1 })], []);
  useMemo(() => { // the lamp glows in its own instance colour
    light.onBeforeCompile = (shader) => { shader.fragmentShader = shader.fragmentShader.replace('#include <color_fragment>', '').replace('#include <emissivemap_fragment>', 'totalEmissiveRadiance = vColor.rgb;'); };
  }, [light]);
  useLayoutEffect(() => { if (mesh.current) writeMatrices(mesh.current, lamps); }, [lamps]);
  const last = useRef(-1);
  useFrame(() => {
    const now = Math.floor(uniforms.uTime.value * 4);
    if (now === last.current || !mesh.current) return;
    last.current = now;
    heads.forEach((h, i) => {
      const phase = signalPhase(h.node, uniforms.uTime.value);
      const state = phase === 'off' ? 'dark' : phase === 'flashing' ? (now % 4 < 2 ? 'amber' : 'dark') : phase === h.axis ? 'green' : phase === `${h.axis}-amber` ? 'amber' : 'red';
      mesh.current.setColorAt(i, LAMPS[state]);
    });
    mesh.current.instanceColor.needsUpdate = true;
  });
  return <><Instances geometry={pole} material={metal} items={heads} />{lamps.length > 0 && <instancedMesh key={lamps.length} ref={mesh} args={[box, light, lamps.length]} raycast={() => null} />}</>;
}

// Cars in car parks and containers in industrial yards.
export function ParkedCars({ city, shadows }) {
  const { cars, containers } = useMemo(() => {
    const out = { cars: [], containers: [] };
    for (const block of city.blocks) {
      if (!['parking', 'yard'].includes(block.ground)) continue;
      const random = seeded(`${city.seed}${block.code}`);
      const near = city.buildings.filter((b) => b.block === block.code);
      const free = (x, z, m) => !insideBuilding(near, x, z, m);
      if (block.ground === 'parking') {
        for (let row = Math.ceil(-block.depth / 34); row <= block.depth / 34; row++) {
          for (const side of [-1, 1]) {
            const v = row * 17 + side * 2.5;
            if (Math.abs(v) > block.depth / 2 - 3) continue;
            for (let col = Math.ceil((-block.width / 2 + 2) / 2.6); (col + 1) * 2.6 < block.width / 2 - 1; col++) {
              if (random() > 0.62) continue;
              const [x, z] = blockPoint(block, (col + 0.5) * 2.6, v);
              if (free(x, z, 3)) out.cars.push({ x, z, y: 0.42, rotation: -block.angle + (random() > 0.5 ? 0 : Math.PI), tint: random() });
            }
          }
        }
      } else {
        for (let i = 0; i < 16; i++) {
          const [u, v] = [(random() - 0.5) * block.width * 0.9, (random() - 0.5) * block.depth * 0.9];
          const [x, z] = blockPoint(block, Math.round(u / 13) * 13, Math.round(v / 2.7) * 2.7);
          if (!free(x, z, 7)) continue;
          for (let level = 0; level < 1 + Math.floor(random() * 3); level++) out.containers.push({ x, z, y: 0.42 + level * 2.6, w: 12.2, h: 2.55, d: 2.44, rotation: -block.angle, tint: random() });
        }
      }
    }
    return out;
  }, [city]);
  const car = useDisposable(() => assemble([{ geometry: boxAt(1.8, 0.75, 4.3, 0, 0.3, 0), color: [1, 1, 1] }, { geometry: boxAt(1.55, 0.5, 2.2, 0, 1.05, -0.2), color: [0.03, 0.04, 0.05] }]), []);
  const box = useDisposable(unitBox, []);
  const [paint, steel] = useDisposable(() => [new MeshStandardMaterial({ vertexColors: true, roughness: 0.35, metalness: 0.4 }), new MeshStandardMaterial({ roughness: 0.7, metalness: 0.2 })], []);
  const pick = (list) => (it) => shade.set(list[Math.floor(it.tint * list.length)]);
  return <><Instances geometry={car} material={paint} items={cars} colors={pick(['#dfe3e6', '#a9b0b6', '#1a1d21', '#30353b', '#7d858c', '#8c1f24', '#1d3f73'])} castShadow={shadows} /><Instances geometry={box} material={steel} items={containers} colors={pick(['#a63d2f', '#2f5f8f', '#3f7a5a', '#b7822f', '#8d949a'])} castShadow={shadows} receiveShadow={shadows} /></>;
}
const shade = new Color();
