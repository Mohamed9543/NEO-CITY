import { Canvas } from '@react-three/fiber';
import { lazy, Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { PCFShadowMap } from 'three';
import { CameraRig } from '../cameras/camera-rig.jsx';
import { LabelLayer, LabelTracker, labelsOf } from '../infrastructure/markers.jsx';
import { Atmosphere } from '../lighting/atmosphere.jsx';
import { createUniforms, UniformContext } from '../materials/uniforms.js';
import { FrameMonitor } from '../performance/monitor.jsx';
import { detectQuality, QUALITY } from '../performance/quality.js';
import { CityScene } from './city-scene.jsx';

const Effects = lazy(() => import('../effects/effects.jsx'));
const ALL = { buildings: true, roads: true, traffic: true, green: true };

// One city, one canvas. Pages pass data and callbacks; nothing in here fetches or knows about routes.
export default function CityCanvas({
  city, states, layers = ALL, paint, floors, field, zone, analysis = false, hour = 14, dayOfYear, weather,
  camera, orbit = false, home, offset, selected, onPick, quality = 'auto', reducedMotion = false, labels = false, onMeasure, onReady, className, label = '3D view of Neo City',
}) {
  const auto = quality === 'auto';
  const [level, setLevel] = useState(() => (auto ? detectQuality() : quality));
  useEffect(() => setLevel(auto ? detectQuality() : quality), [auto, quality]);
  const settings = QUALITY[level];
  const uniforms = useMemo(createUniforms, []);
  uniforms.uWind.value = Math.min(1, (weather?.windSpeed ?? 4) / 12);
  const [hovered, setHovered] = useState(null);
  const [visible, setVisible] = useState(true);
  const host = useRef(null);
  const tip = useRef(null);
  const nodes = useRef(new Map());
  const tags = useMemo(() => labelsOf(city, { districts: labels, emergency: layers.emergency }), [city, labels, layers.emergency]);

  // Nothing is drawn while the city is scrolled out of view.
  useEffect(() => {
    const observer = new IntersectionObserver(([e]) => setVisible(e.isIntersecting));
    observer.observe(host.current);
    return () => observer.disconnect();
  }, []);

  const hover = useCallback((item, event) => {
    setHovered((old) => (old?.code === item?.code ? old : item));
    if (event && tip.current) { const box = host.current.getBoundingClientRect(); tip.current.style.transform = `translate(${Math.min(event.clientX - box.left + 14, box.width - 220)}px, ${event.clientY - box.top + 14}px)`; }
  }, []);
  const name = useMemo(() => {
    if (!hovered) return null;
    const list = { building: city.buildings, road: city.roads, sensor: city.sensors, intersection: city.intersections }[hovered.kind];
    return list.find((x) => x.code === hovered.code)?.name;
  }, [hovered, city]);

  return (
    <div ref={host} className={className} style={{ cursor: hovered ? 'pointer' : undefined }}>
      <Canvas
        frameloop={visible ? 'always' : 'never'} dpr={[1, settings.dpr]} shadows={{ type: PCFShadowMap }}
        gl={{ antialias: true, powerPreference: 'high-performance', stencil: false }} camera={{ fov: 42, near: 4, far: 9500, position: [900, 620, 900] }}
        onCreated={(root) => { const { gl } = root; if (import.meta.env.DEV) window.__city = root; // read by scripts/measure-3d.mjs
          Object.assign(gl.domElement, { tabIndex: camera ? 0 : -1 }); gl.domElement.setAttribute('role', 'img'); gl.domElement.setAttribute('aria-label', camera ? `${label}. Drag to turn, scroll to zoom, or use W A S D to move.` : label); onReady?.(); }}
        onPointerMissed={(e) => { if (onPick && e.type === 'click') onPick(null); }}
      >
        <UniformContext value={uniforms}>
          <FrameMonitor level={level} auto={auto} onLevel={setLevel} onMeasure={onMeasure} />
          <Atmosphere hour={hour} dayOfYear={dayOfYear} cloud={weather?.cloudCover} analysis={analysis} quality={settings} bounds={city.bounds} revision={`${city.revision}${Boolean(floors)}${JSON.stringify(layers)}`} />
          <CameraRig city={city} command={camera} orbit={orbit} home={home} offset={offset} reduced={reducedMotion} />
          <CityScene city={city} states={states} layers={layers} paint={paint} floors={floors} field={field} zone={zone} selected={selected} hovered={hovered} onPick={onPick} onHover={hover} quality={settings} moving={!reducedMotion} wind={weather?.windSpeed} />
          <LabelTracker labels={tags} nodes={nodes} />
          {settings.effects && <Suspense fallback={null}><Effects occlusion={settings.occlusion} /></Suspense>}
        </UniformContext>
      </Canvas>
      <LabelLayer labels={tags} nodes={nodes} onPick={onPick} />
      <div ref={tip} aria-hidden className={`pointer-events-none absolute top-0 left-0 z-10 max-w-52 truncate rounded-sm border border-line-strong bg-raised px-2 py-1 text-xs font-medium shadow-pop transition-opacity ${name ? 'opacity-100' : 'opacity-0'}`}>{name}</div>
    </div>
  );
}
