// What each graphics setting turns on. `auto` starts from the device and steps down if frames are slow.
export const QUALITY = {
  low: { dpr: 1, shadows: 0, vehicles: 220, trees: 0.3, details: false, effects: false, reflections: 64 },
  medium: { dpr: 1.25, shadows: 2048, vehicles: 480, trees: 0.6, details: true, effects: false, reflections: 128 },
  high: { dpr: 1.5, shadows: 4096, vehicles: 900, trees: 1, details: true, effects: true, reflections: 256 },
  ultra: { dpr: 2, shadows: 4096, vehicles: 1600, trees: 1, details: true, effects: true, occlusion: true, reflections: 256 },
};
export const LEVELS = Object.keys(QUALITY);

export function detectQuality() {
  const touch = matchMedia('(pointer: coarse)').matches;
  const cores = navigator.hardwareConcurrency ?? 4;
  if (touch || cores <= 4) return 'low';
  return cores >= 8 ? 'high' : 'medium';
}
let supported;
export function webglAvailable() {
  if (supported === undefined) {
    try {
      const context = document.createElement('canvas').getContext('webgl2');
      supported = Boolean(context);
      context?.getExtension('WEBGL_lose_context')?.loseContext();
    } catch { supported = false; }
  }
  return supported;
}
