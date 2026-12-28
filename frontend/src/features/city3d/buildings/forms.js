import { seeded } from '../utils/random.js';

// Facade indexes understood by the facade shader.
export const FACADE = { glass: 0, ribbon: 1, punched: 2, balcony: 3, corrugated: 4, civic: 5, plain: 6, tile: 7 };

// Turns one building record into a few primitive parts. Offsets are local to the building; y is the base of the part.
// Returns { parts, roof } where roof is the flat surface that carries solar panels and plant.
export function buildingForm(b) {
  const { width: w, depth: d, height: h } = b;
  const random = seeded(b.seed);
  const facade = FACADE[b.facade] ?? FACADE.punched;
  const parts = [];
  const add = (shape, x, y, z, pw, ph, pd, extra) => parts.push({ shape, x, y, z, w: pw, h: ph, d: pd, rotation: 0, facade, ...extra });
  const box = (...args) => add('box', ...args);
  const plain = { facade: FACADE.plain };
  let roof = { y: h, w, d };

  const forms = {
    slab() {
      box(0, 0, 0, w, h, d);
      if (b.floors > 3) { box(w * 0.12, h, 0, w * 0.4, 3, d * 0.16, plain); }
    },
    house() {
      const eaves = h * 0.68;
      box(0, 0, 0, w, eaves, d);
      add('gable', 0, eaves, 0, w * 1.08, h - eaves + 0.6, d * 1.08, { facade: FACADE.tile });
      box(w * 0.26, eaves, d * 0.18, 1.1, h - eaves + 1.4, 1.1, plain);
      roof = null;
    },
    tower() {
      const podium = Math.min(12, h * 0.2);
      box(0, 0, 0, w, podium, d, { facade: FACADE.ribbon });
      box(0, podium, 0, w * 0.86, h - podium, d * 0.86);
      box(0, h, 0, w * 0.5, 4, d * 0.5, plain);
      roof = { y: h, w: w * 0.86, d: d * 0.86, core: true };
    },
    setback() {
      const tiers = [[1, 0, 0.46], [0.8, 0.46, 0.8], [0.58, 0.8, 1]];
      for (const [k, from, to] of tiers) box(0, h * from, 0, w * k, h * (to - from), d * k);
      box(0, h, 0, w * 0.3, 5, d * 0.3, plain);
      roof = { y: h, w: w * 0.58, d: d * 0.58, core: true };
    },
    stepped() {
      const n = 3;
      const side = random() > 0.5 ? 1 : -1;
      for (let i = 0; i < n; i++) { const k = 1 - i * 0.27; box((side * w * (1 - k)) / 2, (h * i) / n, 0, w * k, h / n, d); }
      roof = { y: h, w: w * 0.46, d, x: (side * w * 0.54) / 2 };
    },
    cylinder() {
      box(0, 0, 0, w * 1.12, 6, d * 1.12, { facade: FACADE.ribbon });
      add('round', 0, 6, 0, w, h - 6, d);
      add('round', 0, h, 0, w * 0.72, 4, d * 0.72, plain);
      roof = null;
    },
    crown() {
      const top = h * 0.9;
      box(0, 0, 0, w, top, d);
      box(0, top, 0, w * 0.82, h - top, d * 0.82, { facade: FACADE.glass, glow: 1 });
      for (const s of [-1, 1]) { box(s * w * 0.47, top, 0, 1.2, h - top + 4, d * 0.94, plain); box(0, top, s * d * 0.47, w * 0.94, h - top + 4, 1.2, plain); }
      roof = null;
    },
    twist() {
      const slices = Math.max(8, Math.round(b.floors / 2));
      for (let i = 0; i < slices; i++) box(0, (h * i) / slices, 0, w * 0.88, h / slices, d * 0.88, { rotation: (i / slices) * 1.35 });
      roof = null;
    },
    spire() {
      const tiers = [[1, 0, 0.3], [0.84, 0.3, 0.55], [0.68, 0.55, 0.76], [0.5, 0.76, 0.91], [0.32, 0.91, 1]];
      for (const [k, from, to] of tiers) { box(0, h * from, 0, w * k, h * (to - from), d * k); box(0, h * to - 1.5, 0, w * k + 1.6, 1.5, d * k + 1.6, { ...plain, glow: 1 }); }
      add('cone', 0, h, 0, w * 0.16, h * 0.24, w * 0.16, plain);
      roof = null;
    },
    dome() {
      add('round', 0, 0, 0, w, h * 0.42, d);
      add('dome', 0, h * 0.42, 0, w * 0.98, h * 0.58, d * 0.98, { facade: FACADE.glass });
      roof = null;
    },
    pavilion() {
      box(0, 0, 0, w * 0.8, h - 0.8, d * 0.78, { facade: FACADE.glass });
      box(0, h - 0.8, 0, w * 1.1, 0.8, d * 1.1, plain);
      for (const s of [-1, 1]) for (const t of [-1, 1]) add('round', s * w * 0.48, 0, t * d * 0.48, 0.7, h - 0.8, 0.7, plain);
      roof = { y: h, w: w * 1.05, d: d * 1.05 };
    },
    hall() {
      box(0, 0, 0, w, h, d);
      add('gable', 0, h, 0, w, 2.4, d, plain);
      const doors = Math.floor(w / 14);
      for (let i = 0; i < doors; i++) box(-w / 2 + (i + 0.5) * (w / doors), 0, d / 2, 4.2, 4.6, 0.7, plain);
      roof = { y: h + 0.4, w: w * 0.96, d: d * 0.42, z: d * 0.25, tilt: Math.atan(2.4 / (d / 2)) };
    },
    tank() {
      add('round', 0, 0, 0, w, h * 0.86, d);
      add('dome', 0, h * 0.86, 0, w, h * 0.14, d, plain);
      roof = null;
    },
    sawtooth() {
      box(0, 0, 0, w, h * 0.72, d);
      const n = Math.max(3, Math.round(d / 11));
      for (let i = 0; i < n; i++) add('saw', 0, h * 0.72, -d / 2 + (i + 0.5) * (d / n), w, h * 0.28, d / n, { facade: FACADE.glass });
      roof = null;
    },
    stacks() {
      box(0, 0, 0, w, h * 0.7, d);
      box(-w * 0.12, h * 0.7, -d * 0.1, w * 0.6, h * 0.3, d * 0.5);
      for (const [x, z, k] of [[0.3, -0.3, 2.9], [0.3, 0.02, 3.3], [0.3, 0.34, 2.6]]) { add('round', w * x, 0, d * z, 4.6, h * k, 4.6, plain); add('round', w * x, h * k - 6, d * z, 4.9, 2.6, 4.9, { facade: FACADE.plain, tint: '#c2503f' }); }
      roof = null;
    },
    canopy() {
      box(0, h - 1, 0, w, 1, d, plain);
      const n = Math.max(3, Math.round(w / 16));
      for (let i = 0; i < n; i++) for (const s of [-1, 1]) add('round', -w / 2 + (i + 0.5) * (w / n), 0, s * d * 0.3, 0.8, h - 1, 0.8, plain);
      box(0, 0, 0, w * 0.3, h - 2.5, d * 0.3, { facade: FACADE.glass });
      roof = { y: h, w, d };
    },
    station() {
      box(0, 0, 0, w, h * 0.42, d, { facade: FACADE.glass });
      add('vault', 0, h * 0.42, 0, w * 0.98, h * 0.58, d * 0.98, { facade: FACADE.glass });
      for (const s of [-1, 1]) box(s * w * 0.5, 0, 0, 3, h * 0.7, d * 1.02, plain);
      roof = null;
    },
    museum() {
      const n = 3;
      for (let i = 0; i < n; i++) box((i - 1) * w * 0.09, (h * i) / n, 0, w * (0.88 - i * 0.06), h / n - 0.5, d * (0.8 + i * 0.05), { rotation: (i - 1) * 0.16 });
      roof = { y: h - 0.5, w: w * 0.6, d: d * 0.6 };
    },
    cross() {
      box(0, 0, 0, w, h * 0.28, d);
      box(0, h * 0.28, 0, w * 0.9, h * 0.72, d * 0.34);
      box(0, h * 0.28, 0, w * 0.32, h * 0.72, d * 0.9);
      roof = { y: h, w: w * 0.3, d: d * 0.34, helipad: true };
    },
  };
  (forms[b.form] ?? forms.slab)();
  return { parts, roof };
}

// How strongly windows light up at night, by use.
export const LIT = { office: 0.34, residential: 0.52, retail: 0.72, industrial: 0.22, civic: 0.42, hospital: 0.86, school: 0.08, transport: 0.8, hotel: 0.5 };
