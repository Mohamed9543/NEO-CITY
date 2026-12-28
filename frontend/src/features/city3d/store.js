import { create } from 'zustand';
import { sunAt, sunsetHour } from './lighting/sun.js';

export const LAYERS = { buildings: 'Buildings', roads: 'Roads', traffic: 'Traffic', energy: 'Energy', pollution: 'Pollution', sensors: 'Sensors', green: 'Green spaces', emergency: 'Emergency services' };
export const MODES = { day: 'Day', sunset: 'Sunset', night: 'Night', infrastructure: 'Infrastructure', traffic: 'Traffic heatmap', energy: 'Energy heatmap', pollution: 'Pollution heatmap' };
export const ANALYSIS = new Set(['infrastructure', 'traffic', 'energy', 'pollution']);
// Day, sunset and night are moments on the clock, so the light and the modelled data always agree.
export const phaseOf = (hour, day) => { const { elevation } = sunAt(hour, day); return elevation > 9 ? 'day' : elevation > -6 ? 'sunset' : 'night'; };
const VISIBLE = { buildings: true, roads: true, traffic: true, energy: false, pollution: false, sensors: false, green: true, emergency: false };

// The explorer's interface state. Server data never lives here.
export const useCity3d = create((set, get) => ({
  selected: null, // { kind: building | road | intersection | sensor | district, code }
  district: '',
  layers: VISIBLE,
  mode: 'real', // real, or one of ANALYSIS
  clock: { live: true, hour: 12, playing: false },
  camera: { view: 'orbit', nonce: 0 }, // orbit | isometric | top | free, or a target to fly to
  quality: null, // null = the user's saved preference
  measured: null, // { fps, calls, triangles }

  select: (selected) => set({ selected }),
  toggleLayer: (layer) => set((s) => ({ layers: { ...s.layers, [layer]: !s.layers[layer] } })),
  setMode: (mode, day) => set((s) => (ANALYSIS.has(mode)
    ? { mode, layers: mode === 'infrastructure' ? { ...s.layers, sensors: true } : s.layers }
    : { mode: 'real', clock: { live: false, playing: false, hour: { day: 12.5, sunset: sunsetHour(day), night: 22 }[mode] } })),
  setClock: (change) => set((s) => ({ clock: { ...s.clock, ...change } })),
  setView: (view) => set((s) => ({ camera: { view, nonce: s.camera.nonce + 1 } })),
  focus: (target) => {
    if (target.kind === 'district') set({ district: target.code });
    set((s) => ({ camera: { view: s.camera.view === 'top' ? 'top' : 'orbit', focus: target, nonce: s.camera.nonce + 1 } }));
  },
  open: (selected) => { get().select(selected); get().focus(selected); },
}));
if (import.meta.env.DEV) window.__cityStore = useCity3d; // read by scripts/measure-3d.mjs
