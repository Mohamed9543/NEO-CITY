// Meanings shared by the pages, the 2D map and the 3D city, so one value always has one colour.
export const DISTRICT_NAMES = { DT: 'Downtown', RS: 'Residential District', BZ: 'Business District', IN: 'Industrial District', GR: 'Green District', TH: 'Transportation Hub' };
export const districtName = (code) => DISTRICT_NAMES[code] ?? code;
export const DISTRICT_OPTIONS = Object.entries(DISTRICT_NAMES).map(([value, label]) => ({ value, label }));

export const SEVERITY_TONE = { info: 'info', low: 'neutral', medium: 'warning', high: 'danger', critical: 'critical' };
export const STATUS_TONE = {
  open: 'success', restricted: 'warning', closed: 'danger', operational: 'success', maintenance: 'warning', degraded: 'warning', offline: 'danger', online: 'success', archived: 'neutral', dark: 'danger', flashing: 'warning', fault: 'danger',
  draft: 'neutral', queued: 'info', running: 'info', paused: 'warning', completed: 'success', stopped: 'neutral', failed: 'danger',
  active: 'success', suspended: 'danger', up: 'success', down: 'danger', 'not configured': 'neutral',
};

// Sequential ramps: one hue each, dark to light on the dark surface.
export const RAMPS = {
  congestion: ['#1f7f63', '#5f9a3f', '#c2a024', '#e0762e', '#f0405a'], // status scale: free flow to stop-and-go, always with a labelled legend
  energy: ['#2a2f45', '#6a4a1c', '#a86c16', '#e39a2d', '#ffd089'],
  pollution: ['#22304a', '#4a3f86', '#7a58c9', '#a884f0', '#dccbff'],
  water: ['#12263f', '#17507a', '#1b7fae', '#3fb0d6', '#a5e4f5'],
  change: ['#1f8fb0', '#4d6d86', '#5b6678', '#9a7440', '#e0962e'], // diverging: below, unchanged, above
};
const rgb = (hex) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
export function rampColor(name, t) {
  const stops = RAMPS[name];
  const p = Math.min(1, Math.max(0, t || 0)) * (stops.length - 1);
  const i = Math.min(stops.length - 2, Math.floor(p));
  const [a, b] = [rgb(stops[i]), rgb(stops[i + 1])];
  return `rgb(${a.map((v, k) => Math.round(v + (b[k] - v) * (p - i))).join(',')})` /* commas: three.js does not parse the space-separated form */;
}
// Congestion 0..1 reads as "time lost"; anything past 0.75 is stop-and-go, so the ramp tops out there.
export const congestionLevel = (c) => (c < 0 ? 'Closed' : c < 0.1 ? 'Free flow' : c < 0.3 ? 'Steady' : c < 0.5 ? 'Slow' : c < 0.7 ? 'Heavy' : 'Stop and go');
export const congestionScale = (c) => Math.min(1, c / 0.75);
export const CLOSED = '#c9d4e3'; // a closed road has no congestion, so it leaves the ramp
export const congestionColor = (c) => (c < 0 ? CLOSED : rampColor('congestion', congestionScale(c)));
export const aqiTone = (aqi) => (aqi <= 50 ? 'success' : aqi <= 100 ? 'warning' : 'danger');

export const SENSOR_LABELS = { traffic: 'Traffic', air: 'Air quality', weather: 'Weather', noise: 'Noise', energy: 'Energy', water: 'Water' };
