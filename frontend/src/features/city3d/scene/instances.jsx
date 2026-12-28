import { useLayoutEffect, useRef } from 'react';
import { writeMatrices } from '../utils/instances.js';

// Static scenery drawn in one call. Never hit by the pointer.
export function Instances({ geometry, material, items, colors, ...props }) {
  const mesh = useRef();
  useLayoutEffect(() => {
    if (!mesh.current) return;
    writeMatrices(mesh.current, items);
    if (colors) { items.forEach((it, i) => mesh.current.setColorAt(i, colors(it, i))); mesh.current.instanceColor.needsUpdate = true; }
  }, [items, colors, geometry, material]);
  if (!items.length) return null;
  return <instancedMesh key={items.length} ref={mesh} args={[geometry, material, items.length]} raycast={() => null} {...props} />;
}
