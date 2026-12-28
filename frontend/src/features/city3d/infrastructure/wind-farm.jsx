import { useFrame } from '@react-three/fiber';
import { useMemo, useRef } from 'react';
import { MeshStandardMaterial } from 'three';
import { useDisposable } from '../hooks/use-instances.js';
import { useUniforms } from '../materials/uniforms.js';
import { Instances } from '../scene/instances.jsx';
import { composeInto, matrix4 } from '../utils/instances.js';
import { hillHeight } from '../utils/plan.js';
import { assemble, boxAt, cylinderAt } from '../utils/shapes.js';

// The city's 45 MW wind farm on the northern ridge: ten turbines whose speed follows the modelled wind.
export function WindFarm({ bounds, wind = 4 }) {
  const uniforms = useUniforms();
  const rotors = useRef();
  const angle = useRef(0);
  const items = useMemo(() => Array.from({ length: 10 }, (_, i) => { const x = -1250 + i * 275 + (i % 2) * 60; const z = bounds.minZ - 1150 - (i % 3) * 130; return { x, z, y: hillHeight(bounds, x, z) - 2, rotation: 0.35, phase: i * 1.7 }; }), [bounds]);
  const [tower, rotor] = useDisposable(() => [
    assemble([{ geometry: cylinderAt(2.4, 105, 0, 0, 0, 10, 1.3), color: [0.85, 0.87, 0.89] }, { geometry: boxAt(4, 4, 10, 0, 103.5, -1), color: [0.85, 0.87, 0.89] }]),
    assemble([0, 1, 2].map((i) => ({ geometry: cylinderAt(1.5, 54, 0, 1, 0, 4, 0.35).scale(1, 1, 0.3).rotateZ((i * Math.PI * 2) / 3), color: [0.92, 0.93, 0.95] }))),
  ], []);
  const material = useDisposable(() => new MeshStandardMaterial({ vertexColors: true, roughness: 0.5 }), []);
  useFrame((_, delta) => {
    // Turbines start at 3 m/s and reach full speed near 12 m/s.
    angle.current -= Math.min(delta, 0.05) * 1.5 * Math.min(1, Math.max(0, (wind - 2.2) / 8));
    items.forEach((t, i) => { composeInto(matrix4, t.x + Math.sin(t.rotation) * 4.6, t.y + 105.5, t.z + Math.cos(t.rotation) * 4.6, 1, 1, 1, t.rotation); rotors.current.setMatrixAt(i, matrix4.multiply(spin.makeRotationZ(angle.current + t.phase))); });
    rotors.current.instanceMatrix.needsUpdate = true;
    material.emissive.setScalar(uniforms.uNight.value * 0.02);
  });
  return <><Instances geometry={tower} material={material} items={items} /><instancedMesh ref={rotors} args={[rotor, material, items.length]} frustumCulled={false} raycast={() => null} /></>;
}
const spin = matrix4.clone();
