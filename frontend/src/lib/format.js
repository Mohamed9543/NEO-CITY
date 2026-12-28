const cache = new Map();
const formatter = (digits) => {
  if (!cache.has(digits)) cache.set(digits, new Intl.NumberFormat('en-GB', { minimumFractionDigits: digits, maximumFractionDigits: digits }));
  return cache.get(digits);
};
const missing = (v) => v === null || v === undefined || Number.isNaN(v);

export const num = (v, digits = 0) => (missing(v) ? 'n/a' : formatter(digits).format(v));
export const pct = (ratio, digits = 0) => (missing(ratio) ? 'n/a' : `${num(ratio * 100, digits)}%`);
export const power = (kw) => (missing(kw) ? ['n/a', ''] : Math.abs(kw) >= 1000 ? [num(kw / 1000, 1), 'MW'] : [num(kw), 'kW']);
export const energy = (kwh) => (missing(kwh) ? ['n/a', ''] : Math.abs(kwh) >= 1e6 ? [num(kwh / 1e6, 2), 'GWh'] : Math.abs(kwh) >= 1000 ? [num(kwh / 1000, 1), 'MWh'] : [num(kwh), 'kWh']);
export const compact = (v) => (missing(v) ? 'n/a' : new Intl.NumberFormat('en-GB', { notation: 'compact', maximumFractionDigits: 1 }).format(v));
export const signed = (v, digits = 1) => `${v > 0 ? '+' : v < 0 ? '\u2212' : ''}${num(Math.abs(v), digits)}`;

// Units: the API is metric. Imperial is a display preference.
const IMPERIAL = { '°C': ['°F', (v) => v * 1.8 + 32], 'km/h': ['mph', (v) => v / 1.609344], 'm/s': ['mph', (v) => v * 2.236936], m: ['ft', (v) => v * 3.28084] };
export function inUnits(value, unit, system) {
  const rule = system === 'imperial' && IMPERIAL[unit];
  return rule && !missing(value) ? [rule[1](value), rule[0]] : [value, unit];
}

// The city has its own clock, so times are shown in city time wherever the viewer is.
let offset = 60;
export const setCityOffset = (minutes) => { offset = minutes; };
export const cityOffset = () => offset;
const cityFormat = (options) => {
  const f = new Intl.DateTimeFormat('en-GB', { timeZone: 'UTC', ...options });
  return (at) => (at ? f.format(new Date(new Date(at).getTime() + offset * 60e3)) : 'n/a');
};
export const clock = cityFormat({ hour: '2-digit', minute: '2-digit' });
export const clockSeconds = cityFormat({ hour: '2-digit', minute: '2-digit', second: '2-digit' });
export const day = cityFormat({ weekday: 'short', day: 'numeric', month: 'short' });
export const dateTime = cityFormat({ day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
export const fullDate = cityFormat({ day: 'numeric', month: 'short', year: 'numeric' });
export const cityHour = (at = new Date()) => { const d = new Date(new Date(at).getTime() + offset * 60e3); return d.getUTCHours() + d.getUTCMinutes() / 60; };

const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto', style: 'short' });
export function ago(at, now = Date.now()) {
  if (!at) return 'never';
  const s = (new Date(at).getTime() - now) / 1000;
  for (const [unit, size] of [['day', 86400], ['hour', 3600], ['minute', 60]]) if (Math.abs(s) >= size) return relative.format(Math.round(s / size), unit);
  return 'just now';
}
export const label = (value) => (value ? String(value).replace(/[_-]/g, ' ').replace(/^./, (c) => c.toUpperCase()) : '');
export const roleName = (role) => ({ SUPER_ADMIN: 'Super admin', CITY_ADMIN: 'City admin', URBAN_ANALYST: 'Urban analyst', OPERATOR: 'Operator', VIEWER: 'Viewer' })[role] ?? role;
