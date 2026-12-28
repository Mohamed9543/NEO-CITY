import { useLayoutEffect, useMemo, useRef } from 'react';
import { Color } from 'three';
import { useDisposable } from '../hooks/use-instances.js';
import { picker } from '../interactions/picking.js';
import { createFacadeMaterial } from '../materials/facade.js';
import { useUniforms } from '../materials/uniforms.js';
import { instanceAttribute, writeMatrices } from '../utils/instances.js';
import { SHAPES } from '../utils/shapes.js';
import { buildingForm, FACADE, LIT } from './forms.js';

const color = new Color();

// Places the local parts of a building in the city. `grow` stretches it vertically (urban growth results).
function placeParts(b, grow = 1) {
  const { parts, roof } = buildingForm(b);
  const [c, s] = [Math.cos(b.rotation), Math.sin(b.rotation)];
  const at = (x, z) => ({ x: b.x + x * c + z * s, z: b.z - x * s + z * c });
  return {
    parts: parts.map((p) => ({ ...p, ...at(p.x, p.z), y: 0.4 + p.y * grow, h: p.h * grow, rotation: b.rotation + p.rotation, building: b })),
    roof: roof && { ...roof, y: 0.4 + roof.y * grow, at, building: b },
  };
}

function Parts({ shape, items, overlay, selected, hovered, shadows, onPick, onHover }) {
  const mesh = useRef();
  const uniforms = useUniforms();
  const count = items.length;
  const geometry = useDisposable(() => {
    const g = SHAPES[shape]();
    instanceAttribute(g, 'aFacade', 4, count, (i) => {
      const { building: b, facade, glow, h, y } = items[i];
      const lit = glow ? 2 : b.status === 'operational' ? LIT[b.type] ?? 0.3 : 0.03;
      return [facade, (b.seed % 997) / 997, facade === FACADE.plain ? h + y : Math.max(2.8, b.height / b.floors), lit];
    });
    instanceAttribute(g, 'aOverlay', 4, count);
    instanceAttribute(g, 'aState', 1, count);
    return g;
  }, [shape, count, items]);
  const material = useDisposable(() => createFacadeMaterial(uniforms, { round: shape === 'round' || shape === 'dome' || shape === 'cone', open: shape === 'vault' }), [uniforms, shape]);

  useLayoutEffect(() => {
    writeMatrices(mesh.current, items);
    items.forEach((it, i) => mesh.current.setColorAt(i, color.set(it.tint ?? (it.facade === FACADE.tile ? ['#8e4a34', '#7a4434', '#5d4a44'][it.building.seed % 3] : it.building.tint))));
    mesh.current.instanceColor.needsUpdate = true;
  }, [items, geometry]);
  useLayoutEffect(() => {
    const { aOverlay } = geometry.attributes;
    items.forEach((it, i) => {
      const value = overlay?.[it.building.code];
      if (value) { color.set(value); aOverlay.setXYZW(i, color.r, color.g, color.b, overlay.strength ?? 1); } else aOverlay.setXYZW(i, 0, 0, 0, 0);
    });
    aOverlay.needsUpdate = true;
  }, [overlay, items, geometry]);
  useLayoutEffect(() => {
    const { aState } = geometry.attributes;
    items.forEach((it, i) => aState.setX(i, it.building.code === selected ? 2 : it.building.code === hovered ? 1 : 0));
    aState.needsUpdate = true;
  }, [selected, hovered, items, geometry]);

  return <instancedMesh key={count} ref={mesh} args={[geometry, material, count]} castShadow={shadows} receiveShadow={shadows} {...picker('building', (i) => items[i]?.building.code, onPick, onHover)} />;
}

export function useBuildingParts(buildings, floors) {
  return useMemo(() => {
    const byShape = {};
    const roofs = [];
    for (const b of buildings) {
      const { parts, roof } = placeParts(b, floors?.[b.code] ? floors[b.code] / b.floors : 1);
      for (const part of parts) (byShape[part.shape] ??= []).push(part);
      if (roof) roofs.push(roof);
    }
    return { shapes: Object.entries(byShape), roofs };
  }, [buildings, floors]);
}
export const Buildings = ({ shapes, ...props }) => shapes.map(([shape, items]) => <Parts key={shape} shape={shape} items={items} {...props} />);
