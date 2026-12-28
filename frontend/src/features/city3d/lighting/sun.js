import { Color, MathUtils, Vector3 } from 'three';

const LATITUDE = 36 * MathUtils.DEG2RAD;

// Sun height and bearing for a local hour. dayOfYear defaults to a spring day.
export function sunAt(hour, dayOfYear = 100) {
  const declination = 23.44 * MathUtils.DEG2RAD * Math.sin((2 * Math.PI * (284 + dayOfYear)) / 365);
  const angle = (hour - 12.4) * 15 * MathUtils.DEG2RAD;
  const sin = Math.sin(LATITUDE) * Math.sin(declination) + Math.cos(LATITUDE) * Math.cos(declination) * Math.cos(angle);
  const elevation = Math.asin(sin);
  // x is east and z is south, so the noon sun stands at +z.
  const direction = new Vector3(-Math.cos(declination) * Math.sin(angle), sin, Math.sin(LATITUDE) * Math.cos(declination) * Math.cos(angle) - Math.cos(LATITUDE) * Math.sin(declination)).normalize();
  return { elevation: elevation * MathUtils.RAD2DEG, direction };
}
export function sunsetHour(dayOfYear, elevation = 5) {
  for (let hour = 13; hour < 23; hour += 0.05) if (sunAt(hour, dayOfYear).elevation <= elevation) return hour;
  return 18;
}
export const dayOfYear = (at) => Math.floor((at - Date.UTC(at.getUTCFullYear(), 0, 0)) / 864e5);

const mix = (a, b, t) => new Color(a).lerp(new Color(b), t);
const step = MathUtils.smoothstep;

// Every light and sky colour of the realistic modes, from the height of the sun alone.
export function palette(elevation, cloud = 0.2) {
  const daylight = step(elevation, -5, 14);
  const night = 1 - step(elevation, -7, 3);
  const gold = Math.exp(-(((elevation - 2.5) / 6.5) ** 2));
  const overcast = cloud * 0.38;
  const zenith = mix('#04081a', '#2f6db5', daylight).lerp(new Color('#4a4a7c'), gold * 0.45).lerp(new Color('#7f8fa3'), overcast * daylight);
  const horizon = mix('#0d1730', '#b9d2e8', daylight).lerp(new Color('#9d96b8'), gold * 0.55).lerp(new Color('#a9b4c0'), overcast * daylight * 0.8);
  const sunUp = elevation > -1.5;
  return {
    night, gold, daylight, zenith, horizon, sunUp,
    glow: horizon.clone().lerp(new Color('#ff8f4e'), gold * 0.92 * (1 - overcast * 0.5)), // the sky on the sun's side
    sun: sunUp ? mix('#ff8a45', '#fff1dc', step(elevation, 0, 24)) : new Color('#8fb0ea'),
    sunIntensity: sunUp ? 5.4 * step(elevation, -2.5, 8) * (1 - overcast * 0.8) + 0.15 : 0.85,
    ambient: 0.6 + 0.65 * daylight,
    exposure: 0.98 + night * 0.42,
    fog: 0.00014 + 0.00007 * gold + overcast * 0.00008,
  };
}
export const MOON = new Vector3(-0.45, 0.72, 0.38).normalize();
