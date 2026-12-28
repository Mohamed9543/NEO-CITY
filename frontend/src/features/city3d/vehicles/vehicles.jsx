import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { AdditiveBlending, Color, MeshBasicMaterial, MeshStandardMaterial, PlaneGeometry } from 'three';
import { useDisposable } from '../hooks/use-instances.js';
import { extend, useUniforms } from '../materials/uniforms.js';
import { composeInto, instanceAttribute, matrix4 } from '../utils/instances.js';
import { assemble, boxAt, cylinderAt } from '../utils/shapes.js';

const PAINTS = ['#dfe3e6', '#c9ced2', '#1a1d21', '#30353b', '#7d858c', '#f2f2ee', '#8c1f24', '#1d3f73', '#2b5a4c', '#a88a5c'].map((c) => new Color(c));
const LARGE = ['#e8ecef', '#2a6cc4', '#d8b23a', '#3b7f63'].map((c) => new Color(c));
const [GLASS, RUBBER, HEAD, TAIL] = [[0.02, 0.03, 0.04], [0.015, 0.015, 0.017], [9, 0, 0], [0, 9, 0]]; // lamps are marked with impossible colours, decoded in the shader
const wheels = (x, z) => [[-x, -z], [x, -z], [-x, z], [x, z]].map(([wx, wz]) => ({ geometry: cylinderAt(0.33, 0.24, 0, 0, 0, 8).rotateZ(Math.PI / 2).translate(wx + 0.12, 0.33, wz), color: RUBBER }));
const carShape = () => assemble([
  { geometry: boxAt(1.8, 0.62, 4.3, 0, 0.34, 0), color: [1, 1, 1] }, { geometry: boxAt(1.55, 0.5, 2.2, 0, 0.94, -0.25), color: GLASS }, { geometry: boxAt(1.45, 0.07, 1.75, 0, 1.42, -0.28), color: [1, 1, 1] }, ...wheels(0.8, 1.35),
  ...[-0.62, 0.62].flatMap((x) => [{ geometry: boxAt(0.38, 0.16, 0.06, x, 0.62, 2.16), color: HEAD }, { geometry: boxAt(0.42, 0.16, 0.06, x, 0.68, -2.16), color: TAIL }]),
]);
const busShape = () => assemble([
  { geometry: boxAt(2.45, 2.5, 10.2, 0, 0.45, 0), color: [1, 1, 1] }, { geometry: boxAt(2.5, 0.95, 9.4, 0, 1.55, 0.1), color: GLASS }, { geometry: boxAt(2.2, 1.2, 0.08, 0, 1.35, 5.09), color: GLASS }, ...wheels(1.1, 3.3),
  ...[-0.9, 0.9].flatMap((x) => [{ geometry: boxAt(0.4, 0.2, 0.06, x, 0.75, 5.12), color: HEAD }, { geometry: boxAt(0.3, 0.3, 0.06, x, 0.9, -5.12), color: TAIL }]),
]);

export function Vehicles({ sim, capacity, running, beams }) {
  const uniforms = useUniforms();
  const [cars, buses, light] = [useRef(), useRef(), useRef()];
  const large = Math.ceil(capacity * 0.2);
  const shapes = useDisposable(() => { const all = [carShape(), busShape()]; all.forEach((g, i) => instanceAttribute(g, 'aBraking', 1, i ? large : capacity)); return all; }, [capacity, large]);
  const material = useDisposable(() => extend(new MeshStandardMaterial({ vertexColors: true, roughness: 0.28, metalness: 0.45 }), uniforms, {
    vertexHead: 'attribute float aBraking; varying float vBraking; varying vec3 vPart;', vertex: 'vBraking = aBraking; vPart = color.rgb;',
    fragmentHead: 'varying float vBraking; varying vec3 vPart;',
    color: 'if (vPart.r > 2.0) diffuseColor.rgb = vec3(0.8); else if (vPart.g > 2.0) diffuseColor.rgb = vec3(0.35, 0.01, 0.015);',
    emissive: 'if (vPart.r > 2.0) totalEmissiveRadiance += vec3(1.0, 0.93, 0.8) * (0.1 + 3.2 * uNight); else if (vPart.g > 2.0) totalEmissiveRadiance += vec3(1.0, 0.03, 0.05) * (0.9 * uNight + 1.6 * vBraking);',
  }), [uniforms]);
  // Light thrown on the road ahead: a flat additive decal per vehicle instead of a real light.
  const [pool, glow] = useDisposable(() => [new PlaneGeometry(1, 1).rotateX(-Math.PI / 2), extend(new MeshBasicMaterial({ transparent: true, depthWrite: false, blending: AdditiveBlending, color: '#ffd9a0' }), uniforms, {
    vertexHead: 'varying vec2 vBeam;', vertex: 'vBeam = uv;', fragmentHead: 'varying vec2 vBeam;',
    color: 'float across = (vBeam.x - 0.5) * 2.0; float ahead = 1.0 - vBeam.y; float cone = smoothstep(0.24 + ahead * 0.76, 0.0, abs(across)); diffuseColor.a = cone * smoothstep(0.0, 0.08, ahead) * pow(1.0 - ahead, 1.6) * 0.34 * uNight;',
  })], [uniforms]);
  useEffect(() => { for (const m of [cars, buses, light]) if (m.current) m.current.frustumCulled = false; });

  useFrame((_, delta) => {
    if (running) sim.step(Math.min(delta, 0.05), uniforms.uTime.value);
    let [c, b] = [0, 0];
    sim.vehicles.forEach((v, i) => {
      if (i >= capacity || (v.large && b >= large)) return;
      const mesh = v.large ? buses.current : cars.current;
      const slot = v.large ? b++ : c++;
      const size = Math.min(1, v.age * 2.5 + 0.02);
      const back = v.length / 2; // s marks the front bumper
      const [x, z] = [v.x - Math.sin(v.heading) * back, v.z - Math.cos(v.heading) * back];
      mesh.setMatrixAt(slot, composeInto(matrix4, x, 0.2, z, size, size, size, v.heading));
      const paints = v.large ? LARGE : PAINTS;
      mesh.setColorAt(slot, paints[Math.floor(v.tint * paints.length)]);
      mesh.geometry.attributes.aBraking.array[slot] = v.braking ? 1 : 0;
      if (beams) light.current.setMatrixAt(i, composeInto(matrix4, v.x + Math.sin(v.heading) * 8, 0.3, v.z + Math.cos(v.heading) * 8, 5.4, 1, 16, v.heading));
    });
    for (const [mesh, count] of [[cars.current, c], [buses.current, b]]) {
      mesh.count = count;
      mesh.instanceMatrix.needsUpdate = true;
      if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
      mesh.geometry.attributes.aBraking.needsUpdate = true;
    }
    if (beams) { light.current.count = Math.min(capacity, sim.vehicles.length); light.current.instanceMatrix.needsUpdate = true; light.current.visible = uniforms.uNight.value > 0.1 && uniforms.uAnalysis.value < 0.5; }
  });
  return (
    <>
      <instancedMesh key={`c${capacity}`} ref={cars} args={[shapes[0], material, capacity]} raycast={() => null} /><instancedMesh key={`b${capacity}`} ref={buses} args={[shapes[1], material, large]} raycast={() => null} />
      {beams && <instancedMesh key={`l${capacity}`} ref={light} args={[pool, glow, capacity]} raycast={() => null} renderOrder={2} />}
    </>
  );
}
