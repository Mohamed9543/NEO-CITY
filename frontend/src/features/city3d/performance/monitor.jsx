import { useFrame, useThree } from '@react-three/fiber';
import { useRef } from 'react';
import { LEVELS } from './quality.js';

// Measures real frame times once a second, reports them, and in automatic mode steps the quality down when they are poor.
export function FrameMonitor({ level, auto, onLevel, onMeasure }) {
  const gl = useThree((s) => s.gl);
  const window_ = useRef({ frames: 0, time: 0, slow: 0, age: 0, calls: 0, triangles: 0 });
  gl.info.autoReset = false; // several passes per frame would otherwise report only the last one
  useFrame((_, delta) => {
    const w = window_.current;
    w.calls = gl.info.render.calls;
    w.triangles = gl.info.render.triangles;
    gl.info.reset();
    if (delta > 0.5) return; // the tab was hidden
    w.frames += 1;
    w.time += delta;
    w.age += delta;
    if (w.time < 1) return;
    const fps = w.frames / w.time;
    onMeasure?.({ fps: Math.round(fps), calls: w.calls, triangles: w.triangles, level });
    w.slow = fps < 32 && w.age > 4 ? w.slow + 1 : 0;
    if (auto && w.slow >= 3 && level !== LEVELS[0]) { w.slow = 0; w.age = 0; onLevel(LEVELS[LEVELS.indexOf(level) - 1]); }
    w.frames = 0;
    w.time = 0;
  }, -2);
  return null;
}
