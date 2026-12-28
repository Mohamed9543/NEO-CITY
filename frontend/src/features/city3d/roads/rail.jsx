import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { MeshStandardMaterial } from 'three';
import { useDisposable } from '../hooks/use-instances.js';
import { useUniforms } from '../materials/uniforms.js';
import { Instances } from '../scene/instances.jsx';
import { composeInto, matrix4 } from '../utils/instances.js';
import { assemble, boxAt, unitBox } from '../utils/shapes.js';

const CARS = 7;
const CAR_LENGTH = 22;

function track(path) {
  const points = [];
  let total = 0;
  path.forEach(([x, z], i) => { if (i) total += Math.hypot(x - path[i - 1][0], z - path[i - 1][1]); points.push({ x, z, at: total }); });
  const sample = (s) => {
    const i = Math.max(1, Math.min(points.length - 1, points.findIndex((p) => p.at >= s) === -1 ? points.length - 1 : points.findIndex((p) => p.at >= s)));
    const [a, b] = [points[i - 1], points[i]];
    const t = (s - a.at) / (b.at - a.at);
    return { x: a.x + (b.x - a.x) * t, z: a.z + (b.z - a.z) * t, rotation: Math.atan2(b.x - a.x, b.z - a.z) };
  };
  return { points, total, sample };
}

export function Railway({ rail, stationX, moving, shadows }) {
  const uniforms = useUniforms();
  const line = useMemo(() => track(rail.path), [rail]);
  const items = useMemo(() => {
    const beds = [];
    const rails = [];
    for (let i = 1; i < line.points.length; i++) {
      const [a, b] = [line.points[i - 1], line.points[i]];
      const d = b.at - a.at;
      const rotation = Math.atan2(b.x - a.x, b.z - a.z);
      const [x, z] = [(a.x + b.x) / 2, (a.z + b.z) / 2];
      beds.push({ x, z, y: -0.4, w: 11, h: 0.8, d: d + 0.4, rotation });
      for (const offset of [-3.6, -2.1, 2.1, 3.6]) rails.push({ x: x + Math.cos(rotation) * offset, z: z - Math.sin(rotation) * offset, y: 0.4, w: 0.16, h: 0.24, d: d + 0.2, rotation });
    }
    const sleepers = [];
    for (let s = 0; s < line.total; s += 3) { const p = line.sample(s); sleepers.push({ ...p, y: 0.32, w: 10, h: 0.12, d: 0.6 }); }
    return { beds, rails, sleepers };
  }, [line]);
  const box = useDisposable(unitBox, []);
  const [ballast, steel, timber] = useDisposable(() => [new MeshStandardMaterial({ color: '#5a5550', roughness: 1 }), new MeshStandardMaterial({ color: '#a9adb0', roughness: 0.35, metalness: 0.8 }), new MeshStandardMaterial({ color: '#4a4642', roughness: 1 })], []);

  const car = useDisposable(() => assemble([
    { geometry: boxAt(3, 2.9, CAR_LENGTH - 0.8, 0, 0.9, 0), color: [0.86, 0.89, 0.92] }, { geometry: boxAt(3.06, 0.95, CAR_LENGTH - 2, 0, 2, 0), color: [0.03, 0.05, 0.08] },
    { geometry: boxAt(3.06, 0.3, CAR_LENGTH - 0.8, 0, 1.45, 0), color: [0, 0.55, 0.78] }, { geometry: boxAt(2.4, 0.5, CAR_LENGTH - 3, 0, 3.8, 0), color: [0.5, 0.54, 0.58] }, { geometry: boxAt(2.4, 0.6, CAR_LENGTH - 4, 0, 0.3, 0), color: [0.08, 0.08, 0.09] },
  ]), []);
  const paint = useDisposable(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.32, metalness: 0.25 }), []);
  const mesh = useRef();
  const state = useRef({ s: line.total * 0.22, v: 0, wait: 0, stopped: false });
  const stationAt = useMemo(() => line.points.reduce((a, p) => (Math.abs(p.x - stationX) < Math.abs(a.x - stationX) ? p : a)).at + (CARS * CAR_LENGTH) / 2, [line, stationX]);
  useFrame((_, delta) => {
    const t = state.current;
    const dt = Math.min(delta, 0.05);
    if (moving) {
      if (t.wait > 0) t.wait -= dt;
      else {
        const toStop = stationAt - t.s;
        const target = !t.stopped && toStop > 0 ? Math.min(27, Math.sqrt(1.7 * Math.max(0, toStop)) + 0.25) : 27;
        t.v += Math.min(1.1 * dt, Math.max(-4 * dt, target - t.v));
        t.s += t.v * dt;
        if (!t.stopped && toStop < 0.6 && toStop > -5) Object.assign(t, { stopped: true, wait: 14, v: 0 });
        if (t.s > line.total + CARS * CAR_LENGTH + 200) Object.assign(t, { s: 0, stopped: false });
      }
    }
    for (let i = 0; i < CARS; i++) {
      const s = t.s - (i + 0.5) * CAR_LENGTH;
      const p = line.sample(Math.min(line.total, Math.max(0, s)));
      const shown = s > 0 && s < line.total ? 1 : 0.0001;
      mesh.current.setMatrixAt(i, composeInto(matrix4, p.x + Math.cos(p.rotation) * 2.85, 0.55, p.z - Math.sin(p.rotation) * 2.85, shown, shown, shown, p.rotation));
    }
    mesh.current.instanceMatrix.needsUpdate = true;
    paint.emissive.setRGB(0.02, 0.03, 0.04).multiplyScalar(uniforms.uNight.value * 4);
  });
  return (
    <>
      <Instances geometry={box} material={ballast} items={items.beds} receiveShadow={shadows} /><Instances geometry={box} material={timber} items={items.sleepers} /><Instances geometry={box} material={steel} items={items.rails} />
      <instancedMesh ref={mesh} args={[car, paint, CARS]} frustumCulled={false} raycast={() => null} />
    </>
  );
}
