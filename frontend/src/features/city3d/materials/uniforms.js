import { createContext, useContext } from 'react';
import { Color } from 'three';

// Shared by every shader in one canvas, so a change of light or mode is one write per frame.
export const createUniforms = () => ({
  uTime: { value: 0 }, uNight: { value: 0 }, uAnalysis: { value: 0 }, uHorizon: { value: new Color('#b9d2e8') }, uZenith: { value: new Color('#2f6db5') }, uWind: { value: 0.4 }, uLate: { value: 0 },
});
export const UniformContext = createContext(null);
export const useUniforms = () => useContext(UniformContext);

// Adds GLSL to a standard material at named points, keeping three.js lighting, shadows and fog.
export function extend(material, uniforms, { vertexHead = '', vertex = '', fragmentHead = '', color = '', roughness = '', metalness = '', normal = '', emissive = '' }) {
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', `#include <common>\n${vertexHead}`).replace('#include <begin_vertex>', `#include <begin_vertex>\n${vertex}`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', `#include <common>\nuniform float uTime, uNight, uAnalysis, uWind, uLate;\nuniform vec3 uHorizon, uZenith;\n${NOISE}\n${fragmentHead}`)
      .replace('#include <color_fragment>', `#include <color_fragment>\n${color}`)
      .replace('#include <roughnessmap_fragment>', `#include <roughnessmap_fragment>\n${roughness}`)
      .replace('#include <metalnessmap_fragment>', `#include <metalnessmap_fragment>\n${metalness}`)
      .replace('#include <normal_fragment_maps>', `#include <normal_fragment_maps>\n${normal}`)
      .replace('#include <emissivemap_fragment>', `#include <emissivemap_fragment>\n${emissive}`);
  };
  return material;
}
const NOISE = /* glsl */ `
float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
float fbm(vec2 p) { return noise(p) * 0.55 + noise(p * 2.1 + 7.3) * 0.3 + noise(p * 4.3 + 3.1) * 0.15; }
// Coverage of [lo, hi] in a repeating cell, blurred by the pixel size so distant patterns average out instead of shimmering.
float band(float f, float lo, float hi, float w) { float s = max(w, 0.0001); float v = smoothstep(lo - s * 0.5, lo + s * 0.5, f) - smoothstep(hi - s * 0.5, hi + s * 0.5, f); return mix(v, hi - lo, smoothstep(0.45, 1.1, w)); }
`;
