import { InstancedBufferAttribute, Matrix4, Quaternion, Vector3, Euler } from 'three';

const [position, quaternion, scale, euler] = [new Vector3(), new Quaternion(), new Vector3(), new Euler()];
export function composeInto(matrix, x, y, z, w, h, d, rotation = 0, tilt = 0) {
  return matrix.compose(position.set(x, y, z), quaternion.setFromEuler(euler.set(tilt, rotation, 0, 'YXZ')), scale.set(w, h, d));
}
export const matrix4 = new Matrix4();

// items: { x, y, z, w, h, d, rotation, tilt }. Writes matrices and refreshes the culling volume.
export function writeMatrices(mesh, items) {
  items.forEach((it, i) => mesh.setMatrixAt(i, composeInto(matrix4, it.x, it.y, it.z, it.w ?? 1, it.h ?? 1, it.d ?? 1, it.rotation, it.tilt)));
  mesh.count = items.length;
  mesh.instanceMatrix.needsUpdate = true;
  mesh.computeBoundingSphere();
}
export function instanceAttribute(geometry, name, size, count, fill) {
  const attribute = new InstancedBufferAttribute(new Float32Array(count * size), size);
  if (fill) for (let i = 0; i < count; i++) attribute.array.set(fill(i), i * size);
  geometry.setAttribute(name, attribute);
  return attribute;
}
