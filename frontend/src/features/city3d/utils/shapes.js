import { BoxGeometry, BufferAttribute, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

// Unit primitives: one metre wide and deep, one metre tall, standing on y = 0.
const extruded = (points, axis) => {
  const shape = new Shape();
  points.forEach(([x, y], i) => (i ? shape.lineTo(x, y) : shape.moveTo(x, y)));
  const geometry = new ExtrudeGeometry(shape, { depth: 1, bevelEnabled: false, steps: 1 }).translate(0, 0, -0.5);
  if (axis === 'x') geometry.rotateY(Math.PI / 2);
  geometry.computeVertexNormals();
  return geometry;
};
export const unitBox = () => new BoxGeometry(1, 1, 1).translate(0, 0.5, 0);
export const SHAPES = {
  box: unitBox,
  round: () => new CylinderGeometry(0.5, 0.5, 1, 28).translate(0, 0.5, 0),
  dome: () => new SphereGeometry(0.5, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 2, 1),
  cone: () => new ConeGeometry(0.5, 1, 10).translate(0, 0.5, 0),
  gable: () => extruded([[-0.5, 0], [0.5, 0], [0, 1]], 'x'),
  saw: () => extruded([[-0.5, 0], [0.5, 0], [0.5, 1]], 'x'),
  vault: () => extruded([[-0.5, 0], [0.5, 0], ...Array.from({ length: 13 }, (_, i) => [Math.cos((i / 12) * Math.PI) * 0.5, Math.sin((i / 12) * Math.PI)]).slice(1, -1)], 'x'),
};

// Joins simple boxes into one geometry with a colour per part, so a car or a bench is a single draw.
export function assemble(parts) {
  const geometry = mergeGeometries(parts.map(({ geometry: g, color }) => {
    const plain = g.index ? g.toNonIndexed() : g;
    for (const name of Object.keys(plain.attributes)) if (!['position', 'normal'].includes(name)) plain.deleteAttribute(name);
    const count = plain.attributes.position.count;
    const colors = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) colors.set(color, i * 3);
    plain.setAttribute('color', new BufferAttribute(colors, 3));
    return plain;
  }));
  parts.forEach(({ geometry: g }) => g.dispose());
  return geometry;
}
export const boxAt = (w, h, d, x, y, z) => new BoxGeometry(w, h, d).translate(x, y + h / 2, z);
export const cylinderAt = (r, h, x, y, z, segments = 8, top = r) => new CylinderGeometry(top, r, h, segments).translate(x, y + h / 2, z);
