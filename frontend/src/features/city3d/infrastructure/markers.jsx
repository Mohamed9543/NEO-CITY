import { useFrame, useThree } from '@react-three/fiber';
import { Flame, Hospital, Shield } from 'lucide-react';
import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color, MeshBasicMaterial, RingGeometry, SphereGeometry, Vector3 } from 'three';
import { useDisposable } from '../hooks/use-instances.js';
import { picker } from '../interactions/picking.js';
import { composeInto, matrix4, writeMatrices } from '../utils/instances.js';
import { districtName } from '@/lib/domain.js';

const STATUS = { online: '#26d99b', degraded: '#ffb547', offline: '#ff5268' };
const SERVICES = { hospital: ['Hospital', Hospital, 'text-[#ff8a99]'], fire: ['Fire station', Flame, 'text-warning'], police: ['Police station', Shield, 'text-primary'] };
const color = new Color();

export function SensorMarkers({ sensors, buildings, selected, onPick, onHover }) {
  const [heads, rings] = [useRef(), useRef()];
  const items = useMemo(() => {
    const roofs = Object.fromEntries(buildings.map((b) => [b.code, b.height + 6]));
    return sensors.map((s) => ({ ...s, y: s.building ? roofs[s.building] ?? 14 : 11 }));
  }, [sensors, buildings]);
  const [ball, ring] = useDisposable(() => [new SphereGeometry(1, 12, 8), new RingGeometry(0.86, 1, 28).rotateX(-Math.PI / 2)], []);
  const [solid, pulse] = useDisposable(() => [new MeshBasicMaterial({ toneMapped: false }), new MeshBasicMaterial({ transparent: true, opacity: 0.6, depthWrite: false, toneMapped: false })], []);
  useLayoutEffect(() => {
    writeMatrices(heads.current, items);
    for (const mesh of [heads.current, rings.current]) { items.forEach((s, i) => mesh.setColorAt(i, color.set(s.code === selected ? '#ffffff' : STATUS[s.status]))); mesh.instanceColor.needsUpdate = true; }
  }, [items, selected]);
  useFrame(({ camera, clock }) => {
    // Constant size on screen, within limits, so they stay visible and clickable from any height.
    items.forEach((s, i) => {
      const size = Math.min(9, Math.max(1.3, Math.hypot(camera.position.x - s.x, camera.position.y - s.y, camera.position.z - s.z) * 0.0068)) * (s.code === selected ? 1.6 : 1);
      heads.current.setMatrixAt(i, composeInto(matrix4, s.x, s.y, s.z, size, size, size));
      const wave = s.status === 'offline' ? 1 : 1 + ((clock.elapsedTime * 0.55 + i * 0.17) % 1) * 1.6;
      rings.current.setMatrixAt(i, composeInto(matrix4, s.x, s.y, s.z, size * wave * 1.3, 1, size * wave * 1.3));
    });
    heads.current.instanceMatrix.needsUpdate = true;
    rings.current.instanceMatrix.needsUpdate = true;
  });
  return (
    <>
      <instancedMesh key={`h${items.length}`} ref={heads} args={[ball, solid, items.length]} renderOrder={3} frustumCulled={false} {...picker('sensor', (i) => items[i]?.code, onPick, onHover)} />
      <instancedMesh key={`r${items.length}`} ref={rings} args={[ring, pulse, items.length]} frustumCulled={false} raycast={() => null} />
    </>
  );
}

// Labels are ordinary DOM laid over the canvas. The scene only moves them, once per frame.
export function labelsOf(city, { districts, emergency }) {
  const out = [];
  if (districts) for (const d of city.districts) out.push({ key: d.code, x: d.x, y: Math.max(40, ...city.buildings.filter((b) => b.district === d.code).map((b) => b.height * 0.62)) + 34, z: d.z, text: districtName(d.code) });
  if (emergency) for (const b of city.buildings) if (SERVICES[b.service]) out.push({ key: b.code, x: b.x, y: b.height + 22, z: b.z, building: b.code, service: SERVICES[b.service] });
  return out;
}
export function LabelLayer({ labels, nodes, onPick }) {
  return (
    <div className="pointer-events-none absolute inset-0 overflow-hidden">
      {labels.map(({ key, text, service, building }) => {
        const [name, Icon, tone] = service ?? [];
        return (
          <div key={key} ref={(node) => { if (node) nodes.current.set(key, node); else nodes.current.delete(key); }} className="absolute top-0 left-0 will-change-transform" style={{ visibility: 'hidden' }}>
            {service ? <button type="button" onClick={() => onPick?.({ kind: 'building', code: building })} className="pointer-events-auto flex items-center gap-1.5 rounded-md border border-line-strong bg-panel/95 px-2 py-1 text-xs font-medium whitespace-nowrap hover:border-primary [&_svg]:size-3.5"><Icon className={tone} aria-hidden />{name}</button>
              : <span className="text-sm font-semibold whitespace-nowrap text-text [text-shadow:0_1px_3px_rgb(0_0_0/0.9),0_0_10px_rgb(0_0_0/0.6)]">{text}</span>}
          </div>
        );
      })}
    </div>
  );
}
const point = new Vector3();
export function LabelTracker({ labels, nodes }) {
  const size = useThree((s) => s.size);
  useFrame(({ camera }) => {
    for (const { key, x, y, z } of labels) {
      const node = nodes.current.get(key);
      if (!node) continue;
      point.set(x, y, z).project(camera);
      const shown = point.z < 1 && Math.abs(point.x) < 1.1 && Math.abs(point.y) < 1.1;
      node.style.visibility = shown ? 'visible' : 'hidden';
      if (shown) node.style.transform = `translate(${((point.x + 1) / 2) * size.width}px, ${((1 - point.y) / 2) * size.height}px) translate(-50%, -50%)`;
    }
  });
  return null;
}
