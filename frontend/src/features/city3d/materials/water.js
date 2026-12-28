import { MeshStandardMaterial } from 'three';
import { extend } from './uniforms.js';

export function createWaterMaterial(uniforms) {
  const material = new MeshStandardMaterial({ color: '#1b4a5c', roughness: 0.12, metalness: 0.3, envMapIntensity: 1.3 });
  extend(material, uniforms, {
    vertexHead: 'varying vec3 vWater;',
    vertex: 'vWater = (modelMatrix * vec4(position, 1.0)).xyz;',
    fragmentHead: 'varying vec3 vWater;',
    color: 'diffuseColor.rgb = mix(diffuseColor.rgb, vec3(0.012, 0.055, 0.1), uAnalysis);',
    roughness: 'roughnessFactor = mix(roughnessFactor, 0.5, uAnalysis);',
    normal: /* glsl */ `
      vec2 flow = vWater.xz; float t = uTime * 0.7;
      float calm = 1.0 - smoothstep(200.0, 1500.0, length(vViewPosition));
      vec2 e = vec2(0.35, 0.0);
      #define WAVE(q) (noise((q) * 0.16 + vec2(t * 0.5, t * 0.16)) + 0.55 * noise((q) * 0.43 - vec2(t * 0.35, -t * 0.42)) + 0.2 * noise((q) * 1.2 + vec2(-t, t * 0.8)))
      float h = WAVE(flow);
      vec3 ripple = normalize(vec3(h - WAVE(flow + e.xy), e.x / mix(0.05, 0.16, calm), h - WAVE(flow + e.yx)));
      normal = normalize((viewMatrix * vec4(ripple, 0.0)).xyz);`,
  });
  material.customProgramCacheKey = () => 'water';
  return material;
}
