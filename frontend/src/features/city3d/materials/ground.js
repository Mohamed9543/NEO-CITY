import { MeshStandardMaterial, Vector4 } from 'three';
import { extend } from './uniforms.js';

// Land outside the city: fields and scrub. Inside: a paved plate that the blocks and roads sit on.
export function createTerrainMaterial(uniforms, city) {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 1 });
  const [xs, zs] = [city.intersections.map((i) => i.x), city.intersections.map((i) => i.z)];
  const [minX, maxX, minZ, maxZ] = [Math.min(...xs), Math.max(...xs), Math.min(...zs), Math.max(...zs)];
  extend(material, { ...uniforms, uCity: { value: new Vector4((minX + maxX) / 2, (minZ + maxZ) / 2, (maxX - minX) / 2, (maxZ - minZ) / 2) } }, {
    vertexHead: 'varying vec3 vGround;',
    vertex: 'vGround = (modelMatrix * vec4(position, 1.0)).xyz;',
    fragmentHead: 'varying vec3 vGround; uniform vec4 uCity;',
    color: /* glsl */ `
      vec2 p = vGround.xz;
      vec2 q = abs(p - uCity.xy) - uCity.zw;
      float outside = length(max(q, 0.0)) + min(max(q.x, q.y), 0.0) ;
      vec2 turned = mat2(0.94, -0.34, 0.34, 0.94) * p / vec2(210.0, 130.0) + fbm(p * 0.0016) * 1.6;
      vec2 field = floor(turned); vec2 inField = fract(turned);
      float pick = hash(field);
      vec3 crop = pick < 0.34 ? vec3(0.085, 0.115, 0.05) : pick < 0.6 ? vec3(0.13, 0.135, 0.06) : pick < 0.8 ? vec3(0.06, 0.09, 0.045) : vec3(0.16, 0.13, 0.08);
      float rows = band(fract(turned.x * 26.0), 0.0, 0.5, fwidth(turned.x * 26.0));
      crop *= 0.86 + 0.16 * rows + 0.22 * (fbm(p * 0.03) - 0.5);
      float hedge = 1.0 - smoothstep(0.0, 0.05, min(min(inField.x, 1.0 - inField.x), min(inField.y, 1.0 - inField.y)));
      vec3 land = mix(crop, vec3(0.045, 0.07, 0.035), hedge * 0.8);
      vec3 paving = vec3(0.24, 0.24, 0.235) * (0.9 + 0.2 * noise(p * 0.5));
      vec3 verge = mix(vec3(0.07, 0.115, 0.042), vec3(0.11, 0.15, 0.058), fbm(p * 0.05));
      vec3 base = mix(paving, mix(verge, land, smoothstep(70.0, 100.0, outside + (fbm(p * 0.02) - 0.5) * 60.0)), smoothstep(12.0, 16.0, outside));
      vec3 flatland = mix(vec3(0.03, 0.045, 0.075), vec3(0.018, 0.027, 0.048), smoothstep(0.0, 60.0, outside));
      diffuseColor.rgb = mix(base, flatland, uAnalysis);`,
  });
  material.customProgramCacheKey = () => 'terrain';
  return material;
}

// Block interiors. aGround: local metres and the kind of ground.
export function createBlockMaterial(uniforms) {
  const material = new MeshStandardMaterial({ color: '#ffffff', roughness: 0.95 });
  extend(material, uniforms, {
    vertexHead: 'attribute vec3 aGround; varying vec3 vBlock;',
    vertex: 'vBlock = aGround;',
    fragmentHead: 'varying vec3 vBlock;',
    color: /* glsl */ `
      vec2 p = vBlock.xy; int kind = int(vBlock.z + 0.5);
      vec3 grass = mix(vec3(0.075, 0.13, 0.045), vec3(0.12, 0.17, 0.06), fbm(p * 0.09)) * (0.86 + 0.28 * noise(p * 1.3));
      vec3 stone = vec3(0.37, 0.36, 0.345);
      vec2 tile = p / (kind == 0 ? 1.6 : 3.2); vec2 tw = fwidth(tile);
      float joint = 1.0 - band(fract(tile.x), 0.03, 0.97, tw.x) * band(fract(tile.y), 0.03, 0.97, tw.y);
      vec3 base;
      if (kind == 0) base = stone * 0.92 * (0.92 + 0.14 * noise(p * 0.8)) * (1.0 - joint * 0.22); // pavement
      else if (kind == 1) base = grass; // garden
      else if (kind == 2) { // campus: lawn crossed by paths
        float path = 1.0 - smoothstep(1.4, 1.7, min(abs(fract(p.x / 38.0 + 0.5) - 0.5) * 38.0, abs(fract(p.y / 30.0 + 0.5) - 0.5) * 30.0));
        base = mix(grass, stone, path);
      } else if (kind == 3) base = mix(stone * 1.12, stone * 0.78, step(0.5, hash(floor(tile)))) * (1.0 - joint * 0.3) * (0.94 + 0.1 * noise(p * 0.4)); // plaza
      else if (kind == 4) { // parking
        base = vec3(0.075, 0.08, 0.088) * (0.9 + 0.2 * noise(p));
        float row = fract(p.y / 17.0); float stall = 1.0 - band(fract(p.x / 2.6), 0.04, 0.96, fwidth(p.x / 2.6));
        base = mix(base, vec3(0.55), stall * (step(row, 0.29) + step(0.71, row)) * 0.7);
      } else if (kind == 5) { // park: meadow with winding paths
        float way = abs(p.y + sin(p.x * 0.035) * 26.0); float loop_ = abs(length(p * vec2(0.62, 1.0)) - 46.0);
        base = mix(grass * 1.08, vec3(0.34, 0.29, 0.21), 1.0 - smoothstep(1.7, 2.1, min(way, loop_)));
      } else base = vec3(0.17, 0.165, 0.155) * (0.8 + 0.34 * fbm(p * 0.12)); // yard
      vec3 model = kind == 0 ? vec3(0.04, 0.06, 0.095) : (kind == 1 || kind == 2 || kind == 5) ? vec3(0.028, 0.062, 0.062) : vec3(0.036, 0.053, 0.085);
      diffuseColor.rgb = mix(base, model, uAnalysis);`,
    emissive: 'totalEmissiveRadiance += diffuseColor.rgb * vec3(1.0, 0.7, 0.42) * uNight * (1.0 - uAnalysis) * (int(vBlock.z + 0.5) == 0 ? 0.3 : 0.07);',
  });
  material.customProgramCacheKey = () => 'block';
  return material;
}
export const GROUND_KIND = { pavement: 0, garden: 1, campus: 2, plaza: 3, parking: 4, park: 5, yard: 6 };
