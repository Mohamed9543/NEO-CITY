import { MeshStandardMaterial } from 'three';
import { extend } from './uniforms.js';

// One material draws every facade. Windows, slabs and ribs are computed from metres on the wall, so 231 buildings with
// different proportions share a handful of instanced meshes and need no textures.
export function createFacadeMaterial(uniforms, { round = false, open = false } = {}) {
  const material = new MeshStandardMaterial({ color: '#ffffff', envMapIntensity: 1, side: open ? 2 : 0 });
  extend(material, uniforms, {
    vertexHead: /* glsl */ `
      attribute vec4 aFacade; // kind, seed, floor height, share of windows lit at night
      attribute vec4 aOverlay; // colour and strength
      attribute float aState; // 0, 1 hovered, 2 selected
      varying vec4 vFacade, vOverlay; varying float vState; varying vec2 vWall; varying vec3 vSide; varying vec3 vMetres; varying vec3 vHalf;`,
    vertex: /* glsl */ `
      vec3 size = vec3(length(instanceMatrix[0].xyz), length(instanceMatrix[1].xyz), length(instanceMatrix[2].xyz));
      vMetres = position * size; vHalf = size * 0.5; vSide = normal; vFacade = aFacade; vOverlay = aOverlay; vState = aState;
      vWall = vec2(${round ? 'uv.x * 3.14159 * size.x' : 'abs(normal.x) > abs(normal.z) ? position.z * size.z : position.x * size.x'}, position.y * size.y + instanceMatrix[3].y);`,
    fragmentHead: /* glsl */ `
      varying vec4 vFacade, vOverlay; varying float vState; varying vec2 vWall; varying vec3 vSide; varying vec3 vMetres; varying vec3 vHalf;
      float gWindow, gRough, gMetal; vec3 gGlow; vec2 gCell;`,
    color: /* glsl */ `
      int kind = int(vFacade.x + 0.5);
      float seed = vFacade.y, floorH = max(2.6, vFacade.z);
      vec3 base = diffuseColor.rgb;
      gWindow = 0.0; gRough = 0.82; gMetal = 0.0; gGlow = vec3(0.0);
      bool roof = vSide.y > 0.55;
      vec2 bay = kind == 0 ? vec2(1.6, floorH) : kind == 1 ? vec2(5.4, floorH) : kind == 2 ? vec2(3.1, floorH) : kind == 3 ? vec2(4.4, floorH) : kind == 5 ? vec2(4.8, floorH) : vec2(1.2, 6.0);
      vec2 grid = vWall / bay + vec2(seed * 7.0, 0.0);
      vec2 f = fract(grid), w = fwidth(grid);
      gCell = floor(grid);
      if (kind == 7) { // roof tiles
        base *= 0.86 + 0.14 * band(fract(vMetres.y * 2.2), 0.12, 1.0, fwidth(vMetres.y * 2.2)); gRough = 0.9;
      } else if (roof) {
        vec2 edge = vHalf.xz - abs(vMetres.xz);
        float parapet = ${round ? '0.0' : 'smoothstep(1.1, 0.7, min(edge.x, edge.y))'};
        base = mix(mix(vec3(0.24, 0.25, 0.27), base, 0.28) * (0.88 + 0.2 * noise(vMetres.xz * 0.35 + seed * 40.0)), base * 0.9, parapet);
      } else if (kind == 4) { // ribbed metal with a strip of high windows
        float rib = band(fract(vWall.x * 0.9), 0.0, 0.5, fwidth(vWall.x * 0.9));
        base *= 0.86 + 0.16 * rib; gRough = 0.55; gMetal = 0.25;
        gWindow = band(fract(vWall.y / 11.0), 0.72, 0.84, fwidth(vWall.y / 11.0)) * band(f.x, 0.06, 0.94, w.x) * 0.8;
        base = mix(base, vec3(0.05, 0.07, 0.09), gWindow);
      } else if (kind == 6) { // louvred plant screens and crowns
        float fin = band(fract(vWall.x / 1.1), 0.0, 0.42, fwidth(vWall.x / 1.1));
        base *= mix(0.42, 0.95, fin); gRough = 0.5; gMetal = 0.35;
      } else {
        vec2 open = kind == 0 ? vec2(0.94, 0.9) : kind == 1 ? vec2(0.97, 0.54) : kind == 2 ? vec2(0.46, 0.52) : kind == 3 ? vec2(0.7, 0.68) : vec2(0.44, 0.74);
        vec2 lo = vec2((1.0 - open.x) * 0.5, kind == 0 ? 0.06 : 0.24);
        gWindow = band(f.x, lo.x, lo.x + open.x, w.x) * band(f.y, lo.y, min(0.98, lo.y + open.y), w.y);
        float vary = hash(gCell + seed * 91.0);
        vec3 glass = kind == 0 ? mix(vec3(0.1, 0.16, 0.21), base * 0.55, 0.5) : vec3(0.075, 0.1, 0.13);
        glass *= mix(1.0, 0.7 + 0.6 * vary, 1.0 - smoothstep(0.3, 1.0, max(w.x, w.y)));
        vec3 wall = kind == 0 ? base * 0.62 : base * (0.93 + 0.09 * noise(vWall * vec2(0.3, 0.12) + seed * 30.0));
        if (kind == 3) wall = mix(wall, base * 1.14, band(f.y, 0.0, 0.13, w.y)); // balcony slabs
        base = mix(wall, glass, gWindow);
        gRough = mix(kind == 0 ? 0.4 : 0.84, 0.07 + 0.08 * vary, gWindow);
        gMetal = gWindow * (kind == 0 ? 0.72 : 0.5);
        // Lights: some floors are busy, most are not, and no two windows match.
        float share = vFacade.w * mix(1.0, kind <= 1 ? 0.38 : 0.62, uLate) * (0.4 + 1.1 * hash(vec2(gCell.y, seed * 57.0)));
        float lit = step(hash(gCell * 1.7 + seed * 13.0), share);
        float far = smoothstep(0.35, 1.0, max(w.x, w.y));
        lit = mix(lit, share * 0.55, far);
        vec3 lamp = mix(vec3(1.0, 0.62, 0.3), vec3(0.78, 0.88, 1.0), step(0.72, hash(gCell.yy + seed)) * (kind <= 1 ? 1.0 : 0.25));
        gGlow = lamp * lit * gWindow * (0.55 + 0.75 * vary) * uNight * 1.25;
        if (vWall.y < floorH * 1.1 && kind != 3) gGlow += vec3(1.0, 0.74, 0.46) * gWindow * uNight * 0.55; // lobby and shopfronts
      }
      if (vFacade.w > 1.5) gGlow = vec3(0.35, 0.85, 1.0) * uNight * 1.1 * (roof ? 0.25 : 1.0); // illuminated crowns
      // Analysis modes drop the materials and read as a clean model.
      vec3 model = vec3(0.055, 0.085, 0.135) * (roof ? 1.35 : 1.0);
      model = mix(model, model * 1.7, (1.0 - gWindow) * (roof || kind >= 6 ? 0.0 : 0.45));
      base = mix(base, model, uAnalysis);
      gGlow *= 1.0 - uAnalysis;
      base = mix(base, vOverlay.rgb * (0.72 + 0.28 * (1.0 - gWindow)), vOverlay.a);
      gRough = mix(gRough, 0.78, max(uAnalysis, vOverlay.a)); gMetal *= 1.0 - max(uAnalysis, vOverlay.a);
      gGlow = mix(gGlow, vOverlay.rgb * 0.22, vOverlay.a);
      base = mix(base, vec3(0.0, 0.66, 1.0), vState > 1.5 ? 0.42 : vState > 0.5 ? 0.3 : 0.0);
      gGlow += vec3(0.0, 0.52, 0.8) * (vState > 1.5 ? 0.34 : vState > 0.5 ? 0.14 : 0.0);
      diffuseColor.rgb = base;`,
    roughness: 'roughnessFactor = gRough;',
    metalness: 'metalnessFactor = gMetal;',
    // Panes are never perfectly aligned, which is what breaks up reflections on real curtain walls.
    normal: 'normal = normalize(normal + (vec3(hash(gCell + 3.1), hash(gCell + 9.7), hash(gCell + 5.3)) - 0.5) * 0.035 * gWindow * gMetal);',
    emissive: 'totalEmissiveRadiance += gGlow;',
  });
  material.customProgramCacheKey = () => `facade-${round}-${open}`;
  return material;
}
