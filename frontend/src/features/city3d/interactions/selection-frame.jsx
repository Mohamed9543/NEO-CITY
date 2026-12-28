import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { BufferAttribute, BufferGeometry, LineBasicMaterial, MeshBasicMaterial, RingGeometry } from 'three';
import { useDisposable } from '../hooks/use-instances.js';

// Corner brackets around a building, or a ring around anything else.
export function SelectionFrame({ city, selected }) {
  const ring = useRef();
  const target = useMemo(() => {
    if (!selected) return null;
    if (selected.kind === 'building') { const b = city.buildings.find((x) => x.code === selected.code); return b && { x: b.x, z: b.z, w: b.width + 4, h: b.height + 4, d: b.depth + 4, rotation: b.rotation }; }
    const p = { sensor: city.sensors, intersection: city.intersections }[selected.kind]?.find((x) => x.code === selected.code);
    return p && { x: p.x, z: p.z, r: selected.kind === 'intersection' ? p.radius * 1.6 : 10 };
  }, [city, selected]);
  const brackets = useDisposable(() => {
    const points = [];
    for (const x of [-0.5, 0.5]) for (const y of [0, 1]) for (const z of [-0.5, 0.5]) for (const [dx, dy, dz] of [[-x * 0.44, 0, 0], [0, (0.5 - y) * 0.36, 0], [0, 0, -z * 0.44]]) points.push(x, y, z, x + dx, y + dy, z + dz);
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(points), 3));
    return g;
  }, []);
  const [line, glow, circle] = useDisposable(() => [new LineBasicMaterial({ color: '#7be8ff', toneMapped: false, fog: false }), new MeshBasicMaterial({ color: '#00d4ff', transparent: true, opacity: 0.9, depthWrite: false, toneMapped: false }), new RingGeometry(0.9, 1, 56).rotateX(-Math.PI / 2)], []);
  useFrame(({ clock }) => { if (ring.current && target?.r) ring.current.scale.setScalar(target.r * (1 + Math.sin(clock.elapsedTime * 3) * 0.05)); });
  if (!target) return null;
  if (target.r) return <mesh ref={ring} geometry={circle} material={glow} position={[target.x, 0.7, target.z]} raycast={() => null} renderOrder={5} />;
  return <lineSegments geometry={brackets} material={line} position={[target.x, 0.5, target.z]} rotation-y={target.rotation} scale={[target.w, target.h, target.d]} raycast={() => null} />;
}
export function HazardZone({ zone }) {
  const [circle, glow] = useDisposable(() => [new RingGeometry(0.985, 1, 120).rotateX(-Math.PI / 2), new MeshBasicMaterial({ color: '#ff5268', transparent: true, opacity: 0.95, depthWrite: false, toneMapped: false })], []);
  return <mesh geometry={circle} material={glow} position={[zone.x, 1.2, zone.z]} scale={[zone.radius, 1, zone.radius]} raycast={() => null} renderOrder={5} />;
}
