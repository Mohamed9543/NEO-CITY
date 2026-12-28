import { MeshStandardMaterial } from 'three';
import { extend } from './uniforms.js';

export const LAMP_SPACING = 32;

// Asphalt, lane markings, crossings and pools of street light, all drawn from metres along and across the road.
export function createRoadMaterial(uniforms) {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.88 });
  extend(material, uniforms, {
    vertexHead: /* glsl */ `
      attribute vec4 aRoad; // length, width, lanes each way, lamps working
      attribute vec4 aOverlay; attribute vec2 aState; // highlight, status: 0 open, 1 restricted, 2 closed
      attribute vec2 aTrim;
      varying vec4 vRoad, vOverlay; varying vec2 vPlace, vRoadState, vTrim;`,
    vertex: 'vRoad = aRoad; vOverlay = aOverlay; vRoadState = aState; vTrim = aTrim; vPlace = vec2(position.x * aRoad.y, (position.z + 0.5) * aRoad.x);',
    fragmentHead: 'varying vec4 vRoad, vOverlay; varying vec2 vPlace, vRoadState, vTrim; float gPaint; vec3 gLight;',
    color: /* glsl */ `
      float across = vPlace.x, along = vPlace.y, half_ = vRoad.y * 0.5;
      float inner = min(along - vTrim.x, vRoad.x - vTrim.y - along); // distance into the open stretch, negative inside a junction
      float px = max(fwidth(across), fwidth(along));
      float far = smoothstep(0.35, 1.6, px);
      vec3 asphalt = vec3(0.07, 0.074, 0.081) * (0.82 + 0.3 * noise(vPlace * 1.7) + 0.16 * noise(vPlace * vec2(0.9, 0.05)));
      float paint = 0.0;
      float lane = 3.3;
      #define LINE(d, w) (1.0 - smoothstep(w, w + max(px, 0.03), abs(d)))
      if (inner > 4.4) {
        if (vRoad.z > 1.5) {
          paint = max(LINE(across - 0.16, 0.06), LINE(across + 0.16, 0.06));
          float dash = band(fract(along / 9.0), 0.0, 0.42, fwidth(along / 9.0));
          paint = max(paint, max(LINE(across - lane - 0.25, 0.07), LINE(across + lane + 0.25, 0.07)) * dash);
        } else paint = LINE(across, 0.07) * band(fract(along / 7.0), 0.0, 0.5, fwidth(along / 7.0));
        paint = max(paint, LINE(abs(across) - (vRoad.z * lane + 0.55), 0.06) * 0.8);
      } else if (inner > 0.4 && inner < 3.4) {
        paint = band(fract(across / 1.1), 0.25, 0.78, fwidth(across / 1.1)) * step(abs(across), vRoad.z * lane + 0.5); // crossing
      } else if (inner > 3.8 && inner < 4.3) paint = step(0.2, abs(across)) * step(abs(across), vRoad.z * lane + 0.4) * 0.9;
      paint *= mix(1.0, 0.35, far);
      float gutter = smoothstep(vRoad.z * lane + 1.0, vRoad.z * lane + 1.5, abs(across));
      asphalt = mix(asphalt, vec3(0.115, 0.12, 0.128), gutter * 0.55);
      vec3 base = mix(asphalt, vec3(0.62, 0.63, 0.62), paint * 0.85);
      gPaint = paint;
      // Lamps stand on both kerbs, half a step apart.
      float near = 0.0;
      for (int side = -1; side <= 1; side += 2) {
        float phase = side < 0 ? 0.0 : ${(LAMP_SPACING / 2).toFixed(1)};
        float d = mod(along - phase, ${LAMP_SPACING.toFixed(1)}); d = min(d, ${LAMP_SPACING.toFixed(1)} - d);
        float e = across - float(side) * (half_ - 1.6);
        near += exp(-(d * d + e * e) / 95.0);
      }
      gLight = vec3(1.0, 0.68, 0.36) * near * uNight * vRoad.w * (0.022 + base * 0.95);
      if (vRoadState.y > 1.5) { float hatch = band(fract((across + along) / 7.0), 0.0, 0.5, fwidth((across + along) / 7.0)); base = mix(base, vec3(0.75, 0.06, 0.1), 0.25 + 0.5 * hatch); }
      else if (vRoadState.y > 0.5) { float hatch = band(fract((across + along) / 9.0), 0.0, 0.3, fwidth((across + along) / 9.0)); base = mix(base, vec3(0.9, 0.5, 0.05), 0.6 * hatch); }
      base = mix(base, vec3(0.075, 0.115, 0.175) + paint * 0.12, uAnalysis * (vRoadState.y > 0.5 ? 0.0 : 1.0));
      gLight *= 1.0 - uAnalysis;
      base = mix(base, vOverlay.rgb, vOverlay.a);
      gLight += vOverlay.rgb * vOverlay.a * (0.35 + 0.5 * uAnalysis);
      base = mix(base, vec3(0.0, 0.66, 1.0), vRoadState.x * 0.55);
      gLight += vec3(0.0, 0.5, 0.8) * vRoadState.x * 0.35;
      diffuseColor.rgb = base;`,
    emissive: 'totalEmissiveRadiance += gLight;',
  });
  material.customProgramCacheKey = () => 'road';
  return material;
}
