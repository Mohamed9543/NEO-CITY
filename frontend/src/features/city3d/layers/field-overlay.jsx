import { useFrame } from '@react-three/fiber';
import { useEffect, useRef } from 'react';
import { Color, DataTexture, FloatType, LinearFilter, PlaneGeometry, RedFormat, ShaderMaterial } from 'three';
import { RAMPS } from '@/lib/domain.js';
import { useDisposable } from '../hooks/use-instances.js';

const material = () => new ShaderMaterial({
  transparent: true, depthWrite: false,
  uniforms: { uField: { value: null }, uRamp: { value: RAMPS.pollution.map((c) => new Color(c)) }, uStrength: { value: 0 }, uTime: { value: 0 } },
  vertexShader: 'varying vec2 vUv; void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    varying vec2 vUv; uniform sampler2D uField; uniform vec3 uRamp[5]; uniform float uStrength;
    void main() {
      float v = clamp(texture2D(uField, vUv).r, 0.0, 1.0);
      float p = v * 4.0; int i = int(min(3.0, floor(p)));
      vec3 c = mix(uRamp[i], uRamp[i + 1], p - float(i));
      vec2 edge = smoothstep(0.0, 0.07, vUv) * smoothstep(0.0, 0.07, 1.0 - vUv);
      gl_FragColor = vec4(c, uStrength * edge.x * edge.y * mix(0.25, 0.7, smoothstep(0.02, 0.75, v)));
      #include <colorspace_fragment>
    }`,
});

// Air quality as a sheet over the streets. Its values come from the model grid; the GPU only blends between cells.
export function FieldOverlay({ field, strength = 1 }) {
  const mesh = useRef();
  const { cols, rows, cell, x0, z0, values, low, high } = field;
  const shader = useDisposable(material, []);
  const plane = useDisposable(() => new PlaneGeometry(cols * cell, rows * cell).rotateX(-Math.PI / 2), [cols, rows, cell]);
  const texture = useDisposable(() => { const t = new DataTexture(new Float32Array(cols * rows), cols, rows, RedFormat, FloatType); t.magFilter = LinearFilter; t.minFilter = LinearFilter; return t; }, [cols, rows]);
  useEffect(() => {
    // Texture rows run from the south edge up; the model's run from the north edge down.
    for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) texture.image.data[(rows - 1 - r) * cols + c] = (values[r * cols + c] - low) / Math.max(1e-6, high - low);
    texture.needsUpdate = true;
    shader.uniforms.uField.value = texture;
  }, [values, low, high, texture, shader, cols, rows]);
  useFrame((_, dt) => { shader.uniforms.uStrength.value += (strength - shader.uniforms.uStrength.value) * Math.min(1, dt * 4); });
  return <mesh ref={mesh} geometry={plane} material={shader} position={[x0 + (cols * cell) / 2, 3.2, z0 + (rows * cell) / 2]} renderOrder={4} raycast={() => null} />;
}
