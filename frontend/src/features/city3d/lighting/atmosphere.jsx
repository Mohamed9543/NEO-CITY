import { useFrame, useThree } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import { BackSide, Color, FogExp2, MathUtils, Mesh, PMREMGenerator, Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { useUniforms } from '../materials/uniforms.js';
import { useDisposable } from '../hooks/use-instances.js';
import { MOON, palette, sunAt } from './sun.js';

const VOID = new Color('#080e1a');
const STUDIO = new Vector3(0.45, 0.78, 0.42).normalize();

const createSky = () => new ShaderMaterial({
  side: BackSide, depthWrite: false, fog: false, toneMapped: true,
  uniforms: { uZenith: { value: new Color() }, uHorizon: { value: new Color() }, uSun: { value: new Vector3() }, uSunColor: { value: new Color() }, uGlow: { value: new Color() }, uNight: { value: 0 }, uGold: { value: 0 }, uCloud: { value: 0.3 }, uAnalysis: { value: 0 }, uTime: { value: 0 }, uProbe: { value: 0 } },
  vertexShader: 'varying vec3 vDir; void main() { vDir = position; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
  fragmentShader: /* glsl */ `
    varying vec3 vDir; uniform vec3 uZenith, uHorizon, uGlow, uSun, uSunColor; uniform float uNight, uGold, uCloud, uAnalysis, uTime, uProbe;
    float hash(vec2 p) { vec3 q = fract(vec3(p.xyx) * 0.1031); q += dot(q, q.yzx + 33.33); return fract((q.x + q.y) * q.z); }
    float noise(vec2 p) { vec2 i = floor(p), f = fract(p); f = f * f * (3.0 - 2.0 * f); return mix(mix(hash(i), hash(i + vec2(1, 0)), f.x), mix(hash(i + vec2(0, 1)), hash(i + vec2(1, 1)), f.x), f.y); }
    float fbm(vec2 p) { float s = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { s += a * noise(p); p = p * 2.03 + 11.7; a *= 0.5; } return s; }
    void main() {
      vec3 d = normalize(vDir);
      float up = max(d.y, 0.0);
      float toSun = max(dot(d, uSun), 0.0);
      float side = dot(normalize(d.xz + 1e-4), normalize(uSun.xz + 1e-4)) * 0.5 + 0.5;
      vec3 low = mix(uHorizon, uGlow, side * side);
      vec3 sky = mix(low, uZenith, pow(up, 0.42));
      sky += uSunColor * (pow(toSun, 6.0) * 0.16 * (0.4 + uGold) + pow(toSun, 40.0) * 0.3 * (1.0 - uNight));
      sky += uSunColor * smoothstep(0.9994, 0.9998, dot(d, uSun)) * (1.0 - uNight) * mix(9.0, 1.0, uProbe);
      if (d.y > 0.01) {
        vec2 p = d.xz / (d.y + 0.12) * 1.5 + uTime * 0.0025;
        float cloud = smoothstep(0.62 - uCloud * 0.32, 0.92 - uCloud * 0.2, fbm(p)) * smoothstep(0.01, 0.16, d.y);
        vec3 lit = mix(vec3(0.05, 0.065, 0.1), mix(vec3(0.92, 0.94, 0.97), uSunColor * 1.05, 0.25 + uGold * 0.5), 1.0 - uNight);
        sky = mix(sky, lit * (0.72 + 0.4 * pow(toSun, 3.0)), cloud * 0.78);
        vec2 grid = floor(d.xz / (d.y + 0.35) * 240.0);
        sky += vec3(0.85, 0.9, 1.0) * step(0.9975, hash(grid)) * hash(grid + 4.0) * uNight * (1.0 - cloud) * smoothstep(0.05, 0.4, d.y) * 0.9;
      }
      vec3 ground = mix(low * 0.5, vec3(0.16, 0.155, 0.15) * (1.0 - uNight), 0.5);
      if (uProbe > 0.5) sky = mix(sky, ground + vec3(0.35, 0.22, 0.1) * uNight * 0.16, smoothstep(0.02, -0.12, d.y)); // what glass reflects below the horizon
      gl_FragColor = vec4(mix(sky, vec3(0.0024, 0.0044, 0.0103), uAnalysis), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
    }`,
});

// Owns every light: sky dome, fog, sun or moon, ambient fill, reflections and exposure. All of it follows one clock.
export function Atmosphere({ hour, dayOfYear, cloud = 0.25, analysis, quality, bounds, revision }) {
  const { gl, scene, camera } = useThree();
  const uniforms = useUniforms();
  const sun = useRef();
  const fill = useRef();
  const dome = useRef();
  const sky = useDisposable(createSky, []);
  const sphere = useDisposable(() => new SphereGeometry(1, 48, 24), []);
  const probe = useMemo(() => { const s = new Scene(); s.add(new Mesh(sphere, sky)); s.children[0].scale.setScalar(50); return s; }, [sphere, sky]);
  const pmrem = useDisposable(() => new PMREMGenerator(gl), [gl]);
  const state = useRef({ hour, analysis: analysis ? 1 : 0, probed: null, shadowed: null, target: null, wait: 0 });
  const span = Math.max(bounds.maxX - bounds.minX, bounds.maxZ - bounds.minZ) * 0.62;
  const center = useMemo(() => new Vector3((bounds.minX + bounds.maxX) / 2, 0, (bounds.minZ + bounds.maxZ) / 2), [bounds]);

  useEffect(() => { scene.fog = new FogExp2('#b9d2e8', 0.0002); return () => { scene.fog = null; state.current.target?.dispose(); scene.environment = null; }; }, [scene]);
  useEffect(() => { gl.shadowMap.autoUpdate = false; state.current.shadowed = null; }, [gl, revision, quality.shadows]);

  useFrame((_, delta) => {
    const s = state.current;
    const dt = Math.min(delta, 0.1);
    // The short way round the clock, so 23:00 to 01:00 does not replay the day.
    const gap = ((hour - s.hour + 36) % 24) - 12;
    s.hour = Math.abs(gap) < 0.004 ? hour : (s.hour + gap * (1 - Math.exp(-dt * 3.2)) + 24) % 24;
    s.analysis = MathUtils.damp(s.analysis, analysis ? 1 : 0, 5, dt);
    const { elevation, direction } = sunAt(s.hour, dayOfYear);
    const p = palette(elevation, cloud);
    const a = s.analysis;

    uniforms.uTime.value += dt;
    uniforms.uNight.value = p.night * (1 - a);
    uniforms.uAnalysis.value = a;
    uniforms.uLate.value = MathUtils.smoothstep((s.hour + 8) % 24, 3.5, 7) * (1 - MathUtils.smoothstep((s.hour + 8) % 24, 13, 15)); // 19:30 to 23:00, until 05:00 to 07:00
    uniforms.uHorizon.value.copy(p.horizon);
    uniforms.uZenith.value.copy(p.zenith);
    Object.entries({ uZenith: p.zenith, uHorizon: p.horizon, uSunColor: p.sun, uGlow: p.glow }).forEach(([k, v]) => sky.uniforms[k].value.copy(v));
    sky.uniforms.uSun.value.copy(p.sunUp ? direction : MOON);
    sky.uniforms.uNight.value = p.night;
    sky.uniforms.uGold.value = p.gold;
    sky.uniforms.uCloud.value = cloud;
    sky.uniforms.uAnalysis.value = a;
    sky.uniforms.uTime.value = uniforms.uTime.value;
    dome.current.position.copy(camera.position);
    if (scene.fog) { scene.fog.color.copy(p.horizon).lerp(p.glow, 0.3).multiplyScalar(0.9).lerp(VOID, a); scene.fog.density = MathUtils.lerp(p.fog, 0.00022, a); }

    const light = a > 0.5 ? STUDIO : p.sunUp ? direction : MOON;
    sun.current.position.copy(center).addScaledVector(light, 1700);
    sun.current.color.copy(p.sun).lerp(new Color('#ffffff'), a);
    sun.current.intensity = MathUtils.lerp(p.sunIntensity, 2.6, a);
    fill.current.color.copy(p.zenith).lerp(new Color('#9fc0e8'), 0.35);
    fill.current.groundColor.set('#6b6257');
    fill.current.intensity = MathUtils.lerp(p.ambient * 0.55, 1.5, a);
    scene.environmentIntensity = MathUtils.lerp(0.55 + p.daylight * 0.5, 0.3, a);
    gl.toneMappingExposure = MathUtils.lerp(p.exposure, 1.05, a);

    // Reflections and shadows are only redrawn when the light has moved enough to notice.
    s.wait -= dt;
    if (s.probed === null || (s.wait <= 0 && Math.abs(elevation - s.probed) > (Math.abs(gap) > 0.02 ? 1.5 : 0.05))) {
      sky.uniforms.uProbe.value = 1;
      sky.uniforms.uAnalysis.value = 0;
      const next = pmrem.fromScene(probe, 0.02, 0.1, 100, { size: quality.reflections });
      sky.uniforms.uProbe.value = 0;
      sky.uniforms.uAnalysis.value = a;
      s.target?.dispose();
      s.target = next;
      scene.environment = next.texture;
      s.probed = elevation;
      s.wait = 0.2;
    }
    if (quality.shadows && (!s.shadowed || s.shadowed.angleTo(light) > 0.006)) { s.shadowed = light.clone(); gl.shadowMap.needsUpdate = true; }
  }, -1);
  return (
    <>
      <mesh ref={dome} geometry={sphere} material={sky} scale={7600} frustumCulled={false} renderOrder={10} /* last of the opaque pass, so hidden sky is never shaded */ raycast={() => null} />
      <hemisphereLight ref={fill} />
      <directionalLight key={quality.shadows} ref={sun} target-position={center} castShadow={quality.shadows > 0} shadow-mapSize={[quality.shadows || 512, quality.shadows || 512]} shadow-bias={-0.0004} shadow-normalBias={0.9} shadow-radius={2}>
        <orthographicCamera attach="shadow-camera" args={[-span, span, span, -span, 200, 3400]} />
      </directionalLight>
    </>
  );
}
