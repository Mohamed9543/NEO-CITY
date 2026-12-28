import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { MeshBasicMaterial, MeshStandardMaterial } from 'three';
import { useDisposable } from '../hooks/use-instances.js';
import { useUniforms } from '../materials/uniforms.js';
import { Instances } from '../scene/instances.jsx';
import { seeded } from '../utils/random.js';
import { assemble, boxAt, cylinderAt, unitBox } from '../utils/shapes.js';

const PANEL_AREA = 6; // m² per kW of solar capacity, as in the energy model

// Solar panels follow the installed capacity of each building, so a change in Infrastructure shows on the roof.
export function SolarPanels({ roofs, highlight }) {
  const uniforms = useUniforms();
  const items = useMemo(() => roofs.flatMap((roof) => {
    const kw = roof.building.solarKw;
    if (!kw) return [];
    const [pw, pd] = [3.6, 1.9];
    const [cols, rows] = [Math.floor((roof.w * 0.86) / (pw + 0.35)), Math.floor((roof.d * 0.86) / (pd + 0.7))];
    const wanted = Math.min(cols * rows, Math.ceil((kw * PANEL_AREA) / (pw * pd)));
    return Array.from({ length: wanted }, (_, i) => {
      const u = ((i % cols) - (cols - 1) / 2) * (pw + 0.35) + (roof.x ?? 0);
      const v = (Math.floor(i / cols) - (rows - 1) / 2) * (pd + 0.7);
      return { ...roof.at(u, v + (roof.z ?? 0)), y: roof.y + 0.35 + (roof.tilt ? -v * Math.tan(roof.tilt) + 0.4 : 0), w: pw, h: 0.08, d: pd, rotation: roof.building.rotation, tilt: roof.tilt ?? 0.2 };
    });
  }), [roofs]);
  const geometry = useDisposable(unitBox, []);
  const material = useDisposable(() => new MeshStandardMaterial({ color: '#0c1f45', roughness: 0.18, metalness: 0.75 }), [uniforms]);
  useFrame(() => { material.emissive.set(highlight ? '#e39a2d' : '#000000'); material.emissiveIntensity = highlight ? 0.75 : 0; });
  return <Instances geometry={geometry} material={material} items={items} />;
}

export function RooftopPlant({ roofs, shadows }) {
  const items = useMemo(() => roofs.flatMap((roof) => {
    if (roof.building.solarKw || roof.helipad || roof.tilt || roof.building.floors < 3) return [];
    const random = seeded(roof.building.seed + 5);
    return Array.from({ length: 2 + Math.floor(random() * 5) }, () => {
      const side = random() > 0.5 ? 1 : -1;
      return { ...roof.at((roof.x ?? 0) + side * roof.w * (0.3 + random() * 0.1), (random() - 0.5) * roof.d * 0.75), y: roof.y, w: 1.6 + random() * 2.4, h: 1 + random() * 1.5, d: 1.4 + random() * 2, rotation: roof.building.rotation };
    });
  }), [roofs]);
  const geometry = useDisposable(unitBox, []);
  const material = useDisposable(() => new MeshStandardMaterial({ color: '#7e858c', roughness: 0.6, metalness: 0.3 }), []);
  return <Instances geometry={geometry} material={material} items={items} castShadow={shadows} />;
}

export function Helipads({ roofs }) {
  const items = useMemo(() => roofs.filter((r) => r.helipad).map((r) => ({ ...r.at(0, 0), y: r.y + 0.2, rotation: r.building.rotation })), [roofs]);
  const geometry = useDisposable(() => assemble([
    { geometry: cylinderAt(8, 0.6, 0, 0, 0, 28), color: [0.12, 0.14, 0.17] }, { geometry: cylinderAt(6.8, 0.1, 0, 0.6, 0, 28), color: [0.7, 0.72, 0.74] }, { geometry: cylinderAt(6.1, 0.12, 0, 0.62, 0, 28), color: [0.12, 0.14, 0.17] },
    ...[[0.9, 5, -1.7, 0], [0.9, 5, 1.7, 0], [3, 0.9, 0, 0]].map(([w, d, x, z]) => ({ geometry: boxAt(w, 0.14, d, x, 0.64, z), color: [0.85, 0.1, 0.14] })),
  ]), []);
  const material = useDisposable(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.8 }), []);
  return <Instances geometry={geometry} material={material} items={items} />;
}

// Red aviation lights on everything tall. They blink together, as real ones are synchronised to do.
export function Beacons({ buildings }) {
  const uniforms = useUniforms();
  const ref = useRef();
  const items = useMemo(() => buildings.flatMap((b) => {
    const tip = b.form === 'stacks' ? b.height * 3.3 : b.form === 'spire' ? b.height * 1.24 : b.height + 5;
    if (tip < 75 && b.form !== 'stacks') return [];
    const [x, z] = b.form === 'stacks' ? [b.width * 0.3, b.depth * 0.02] : [0, 0];
    const [c, s] = [Math.cos(b.rotation), Math.sin(b.rotation)];
    return [{ x: b.x + x * c + z * s, y: tip + 0.8, z: b.z - x * s + z * c, w: 1.7, h: 1.7, d: 1.7 }];
  }), [buildings]);
  const geometry = useDisposable(unitBox, []);
  const material = useDisposable(() => new MeshBasicMaterial({ color: '#ff2b3d', toneMapped: false }), []);
  useFrame(() => { if (ref.current) ref.current.visible = uniforms.uNight.value > 0.35 && uniforms.uAnalysis.value < 0.5 && uniforms.uTime.value % 2 < 1.1; });
  return <group ref={ref}><Instances geometry={geometry} material={material} items={items} /></group>;
}
