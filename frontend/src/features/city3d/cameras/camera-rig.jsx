import { CameraControls } from '@react-three/drei';
import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { Box3, MathUtils, Vector3 } from 'three';

const FOV = 42;
const ISOMETRIC_FOV = 11; // a long lens from far away: parallel lines without a separate camera
const HOME = { azimuth: 0.62, polar: 1.13, distance: 1250 };
const KEYS = { KeyW: [0, 1, 0], ArrowUp: [0, 1, 0], KeyS: [0, -1, 0], ArrowDown: [0, -1, 0], KeyA: [-1, 0, 0], ArrowLeft: [-1, 0, 0], KeyD: [1, 0, 0], ArrowRight: [1, 0, 0], KeyE: [0, 0, 1], KeyQ: [0, 0, -1] };

// Where to look from for an object: far enough to see all of it, from the south-east.
export function framing(city, { kind, code }) {
  if (kind === 'district') { const d = city.districts.find((x) => x.code === code); return d && { x: d.x, y: 20, z: d.z, distance: 520, polar: 1.05 }; }
  if (kind === 'building') { const b = city.buildings.find((x) => x.code === code); return b && { x: b.x, y: b.height * 0.42, z: b.z, distance: Math.max(95, b.height * 1.9, Math.max(b.width, b.depth) * 2.4), polar: 1.02 }; }
  if (kind === 'road') { const r = city.roads.find((x) => x.code === code); return r && { x: (r.a.x + r.b.x) / 2, y: 2, z: (r.a.z + r.b.z) / 2, distance: 190, polar: 0.92 }; }
  const point = (kind === 'sensor' ? city.sensors : city.intersections).find((x) => x.code === code);
  return point && { x: point.x, y: 4, z: point.z, distance: 130, polar: 0.98 };
}

export function CameraRig({ city, command, orbit, reduced, home = HOME, offset = 0 }) {
  const controls = useRef();
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const lens = useRef(FOV);
  const { view = 'orbit', focus, nonce } = command ?? {};
  const center = useMemo(() => new Vector3((city.bounds.minX + city.bounds.maxX) / 2, 0, (city.bounds.minZ + city.bounds.maxZ) / 2), [city.bounds]);

  useEffect(() => {
    const c = controls.current;
    const place = (t, azimuth, polar, distance, smooth) => {
      c.moveTo(t.x, t.y ?? 0, t.z, smooth);
      c.rotateTo(azimuth, polar, smooth);
      c.dollyTo(distance, smooth);
    };
    const { minX, maxX, minZ, maxZ } = city.bounds;
    c.setBoundary(new Box3(new Vector3(minX - 250, 0, minZ - 250), new Vector3(maxX + 250, 260, maxZ + 250)));
    const smooth = Boolean(nonce) && !reduced;
    const target = focus && framing(city, focus);
    c.minPolarAngle = view === 'top' ? 0 : 0.12;
    c.maxPolarAngle = view === 'top' ? 0.001 : 1.52;
    lens.current = view === 'isometric' ? ISOMETRIC_FOV : FOV;
    const scale = Math.tan((FOV * MathUtils.DEG2RAD) / 2) / Math.tan((lens.current * MathUtils.DEG2RAD) / 2);
    c.maxDistance = 2300 * scale;
    if (target) place(target, view === 'top' ? 0 : 0.7, view === 'top' ? 0 : target.polar, target.distance * scale, smooth);
    else if (view === 'top') place(center, 0, 0, 1500, smooth);
    else if (view === 'isometric') place(center, Math.PI / 4, 0.9553, 1250 * scale, smooth);
    else if (view === 'free') place({ x: 60, y: 12, z: 60 }, 0.35, 1.38, 190, smooth);
    else place({ x: center.x + offset, z: center.z }, home.azimuth, home.polar, home.distance, smooth);
  }, [city, view, focus, nonce, reduced, center, home, offset]);

  // W A S D moves, Q and E change height. Only while the city has focus, so typing elsewhere is never captured.
  const held = useRef(new Set());
  useEffect(() => {
    if (!command) return undefined;
    const down = (e) => { if (KEYS[e.code] && !e.ctrlKey && !e.metaKey && !e.altKey) { held.current.add(e.code); e.preventDefault(); } };
    const up = (e) => held.current.delete(e.code);
    const clear = () => held.current.clear();
    canvas.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    canvas.addEventListener('blur', clear);
    return () => { canvas.removeEventListener('keydown', down); window.removeEventListener('keyup', up); canvas.removeEventListener('blur', clear); };
  }, [canvas, Boolean(command)]); // eslint-disable-line react-hooks/exhaustive-deps

  useFrame((_, delta) => {
    const c = controls.current;
    const dt = Math.min(delta, 0.05);
    if (Math.abs(camera.fov - lens.current) > 0.02) { camera.fov = reduced ? lens.current : MathUtils.damp(camera.fov, lens.current, 5, dt); camera.updateProjectionMatrix(); }
    if (held.current.size) {
      const move = [...held.current].reduce((m, k) => m.map((v, i) => v + KEYS[k][i]), [0, 0, 0]);
      const speed = Math.max(28, c.distance * 0.75) * dt;
      if (move[1]) c.forward(move[1] * speed, true);
      if (move[0]) c.truck(move[0] * speed, 0, true);
      if (move[2]) c.elevate(move[2] * speed * 0.7, true);
    }
    if (orbit && !reduced) c.rotate(dt * 0.022, 0, false);
  });
  return <CameraControls ref={controls} makeDefault smoothTime={0.55} draggingSmoothTime={0.12} minDistance={14} dollySpeed={0.7} enabled={Boolean(command)} />;
}
