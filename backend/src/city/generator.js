// Procedural city generator. Pure: (seed) -> plain objects, no I/O.
// Units are metres. +x is east, +z is south. The origin is the city centre.
import { createRandom } from './random.js';

const COLS = 9;
const ROWS = 9;
const X0 = -640;
const STEP_X = 160;
const ROW_Z = [-500, -380, -260, -140, -20, 130, 250, 370, 490];
const RIVER_ROW = 4; // the river runs between node rows 4 and 5
const RIVER_Z = 55;
export const RIVER_WIDTH = 92;
const BRIDGE_COLS = new Set([0, 2, 4, 6, 8]);
const ARTERIAL_COLS = new Set([2, 4, 6]);
const ARTERIAL_ROWS = new Set([2, 4, 5]);

// Fictional anchor in the open Atlantic, so no real place is implied by the coordinates.
export const GEO_ORIGIN = { lon: -30, lat: 40 };
export function toLonLat(x, z) {
  const lat = GEO_ORIGIN.lat - z / 111320;
  const lon = GEO_ORIGIN.lon + x / (111320 * Math.cos((GEO_ORIGIN.lat * Math.PI) / 180));
  return [Number(lon.toFixed(7)), Number(lat.toFixed(7))];
}

// Bends the grid slightly so streets read as grown rather than stamped.
export function warp(x, z) {
  return [
    x + 26 * Math.sin(z / 190 + 0.7) + 10 * Math.sin(x / 170),
    z + 22 * Math.sin(x / 260 + 0.4) + 8 * Math.sin(z / 140),
  ];
}

export const DISTRICTS = [
  { code: 'DT', name: 'Downtown', kind: 'downtown', color: '#00D4FF', description: 'High-rise core with the tallest towers, offices and flagship retail.' },
  { code: 'RS', name: 'Residential District', kind: 'residential', color: '#FFB547', description: 'Houses, terraces and mid-rise apartments around planted courtyards.' },
  { code: 'BZ', name: 'Business District', kind: 'business', color: '#397BFF', description: 'Glass office campuses and conference hotels.' },
  { code: 'IN', name: 'Industrial District', kind: 'industrial', color: '#FF8A5C', description: 'Factories, logistics halls, tank farms and the combined heat plant.' },
  { code: 'GR', name: 'Green District', kind: 'green', color: '#26D99B', description: 'Central park, lake, conservatory and cultural institutions.' },
  { code: 'TH', name: 'Transportation Hub', kind: 'transport', color: '#9B7CFF', description: 'Central station, bus terminal, park-and-ride and hotels.' },
];

function districtOf(c, r) {
  if (r < RIVER_ROW) {
    if (c <= 2 || r === 0) return c >= 6 ? 'BZ' : 'RS';
    return c <= 5 ? 'DT' : 'BZ';
  }
  if (c <= 2) return 'TH';
  return c <= 4 ? 'GR' : 'IN';
}

// The two central blocks east of the hub merge into one large park.
const inPark = (c, r) => (c === 3 || c === 4) && (r === 5 || r === 6);
const removedEdge = (c, r, vertical) =>
  vertical ? c === 4 && (r === 5 || r === 6) : r === 6 && (c === 3 || c === 4);

const ROAD_CLASS = {
  ring: { lanes: 2, speedLimit: 70, width: 20 },
  arterial: { lanes: 2, speedLimit: 50, width: 19 },
  local: { lanes: 1, speedLimit: 40, width: 11 },
};
export const LANE_CAPACITY = 900; // vehicles per hour per lane at a signalised approach

const STREETS_EW = ['North Ring', 'Alder Street', 'Meridian Avenue', 'Foundry Street', 'Riverside North', 'Riverside South', 'Garden Street', 'Station Road', 'South Ring'];
const STREETS_NS = ['West Ring', 'Orchard Street', 'Harbour Avenue', 'Museum Street', 'Neo Boulevard', 'Exchange Street', 'Union Avenue', 'Workshop Street', 'East Ring'];

const EUI = { office: 185, residential: 95, retail: 230, industrial: 320, civic: 150, hospital: 390, school: 120, transport: 210, hotel: 240 }; // kWh/m²/year
const AREA_PER_PERSON = { office: 34, residential: 32, retail: 45, industrial: 95, civic: 35, hospital: 32, school: 14, transport: 60, hotel: 45 };
export { EUI, AREA_PER_PERSON };

const FLOOR_HEIGHT = { office: 3.9, residential: 3.1, retail: 4.6, industrial: 5.5, civic: 4.8, hospital: 4.2, school: 3.8, transport: 6, hotel: 3.4 };

const TINTS = {
  glass: ['#7FA6BF', '#5E8CA8', '#89A7A8', '#6C86A6', '#9DB4BF', '#4F7690', '#A3A08F'],
  ribbon: ['#C9CCCB', '#B5BDC2', '#D6D1C6', '#A9B1B3', '#C2B8A8'],
  punched: ['#B08968', '#A9745B', '#C7B299', '#8F7F70', '#BFA58A', '#9C6B55', '#D2C4AE'],
  balcony: ['#D9D3C7', '#CBB79E', '#E0DCD2', '#B9C0BE', '#D1A98A'],
  corrugated: ['#8E9AA0', '#A5A89F', '#6F8794', '#B0785A', '#93A08F'],
  civic: ['#DAD5C8', '#C8CDD0', '#E3DED2'],
  house: ['#E3D8C6', '#C9A58A', '#D8C2A4', '#B6B9B2', '#CDB9A6', '#A97F68'],
};

const NAMES = {
  DT: ['Aurora', 'Helix', 'Keystone', 'Vantage', 'Obsidian', 'Lattice', 'Summit', 'Halcyon', 'Beacon', 'Zenith', 'Parallax', 'Crown', 'Vertex', 'Solace', 'Prism', 'Axiom'],
  BZ: ['Meridian', 'Exchange', 'Ledger', 'Atlas', 'Quorum', 'Northgate', 'Cobalt', 'Tessera', 'Harbour', 'Compass', 'Arcade', 'Union'],
  RS: ['Linden', 'Willow', 'Maple', 'Orchard', 'Juniper', 'Rowan', 'Hazel', 'Alder', 'Cedar', 'Birch', 'Elm', 'Laurel'],
  IN: ['Foundry', 'Anvil', 'Kiln', 'Crucible', 'Forge', 'Gantry', 'Tannery', 'Millwright', 'Dynamo', 'Turbine'],
  GR: ['Conservatory', 'Gallery', 'Pavilion', 'Arboretum'],
  TH: ['Terminal', 'Concourse', 'Junction', 'Platform', 'Transit', 'Interchange', 'Waypoint'],
};

const distance = (a, b) => Math.hypot(a.x - b.x, a.z - b.z);
const round = (n, d = 2) => Number(n.toFixed(d));
const pad = (n, w) => String(n).padStart(w, '0');

function buildNetwork(random) {
  const nodes = new Map();
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (c === 4 && r === 6) continue; // inside the park
      const [x, z] = warp(X0 + c * STEP_X, ROW_Z[r]);
      nodes.set(`${c}:${r}`, { c, r, x: round(x), z: round(z) });
    }
  }

  const roads = [];
  const addRoad = (a, b, kind, name, isBridge) => {
    const spec = ROAD_CLASS[kind];
    roads.push({
      code: `RD-${pad(roads.length + 1, 3)}`,
      name,
      kind,
      isBridge,
      from: `${a.c}:${a.r}`,
      to: `${b.c}:${b.r}`,
      a: { x: a.x, z: a.z },
      b: { x: b.x, z: b.z },
      length: round(distance(a, b), 1),
      lanes: spec.lanes,
      speedLimit: spec.speedLimit,
      width: spec.width,
      capacity: spec.lanes * 2 * LANE_CAPACITY,
      loadFactor: round(random.range(0.78, 1.18), 3),
      status: 'open',
    });
  };

  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS - 1; c++) {
      if (removedEdge(c, r, false)) continue;
      const kind = r === 0 || r === ROWS - 1 ? 'ring' : ARTERIAL_ROWS.has(r) ? 'arterial' : 'local';
      addRoad(nodes.get(`${c}:${r}`), nodes.get(`${c + 1}:${r}`), kind, STREETS_EW[r], false);
    }
  }
  for (let c = 0; c < COLS; c++) {
    for (let r = 0; r < ROWS - 1; r++) {
      if (removedEdge(c, r, true)) continue;
      const crossing = r === RIVER_ROW;
      if (crossing && !BRIDGE_COLS.has(c)) continue;
      const kind = c === 0 || c === COLS - 1 ? 'ring' : ARTERIAL_COLS.has(c) ? 'arterial' : 'local';
      const name = crossing ? `${STREETS_NS[c].split(' ')[0]} Bridge` : STREETS_NS[c];
      addRoad(nodes.get(`${c}:${r}`), nodes.get(`${c}:${r + 1}`), kind, name, crossing);
    }
  }

  const intersections = [];
  const codeByKey = new Map();
  for (const [key, node] of nodes) {
    const joined = roads.filter((road) => road.from === key || road.to === key);
    const code = `IX-${pad(intersections.length + 1, 3)}`;
    codeByKey.set(key, code);
    intersections.push({
      code,
      name: `${STREETS_EW[node.r]} / ${STREETS_NS[node.c]}`,
      x: node.x,
      z: node.z,
      radius: Math.max(...joined.map((road) => road.width)) / 2,
      degree: joined.length,
      signalized: joined.length >= 3,
      cycleSeconds: 60 + 10 * random.int(0, 3),
      greenShare: 0.5,
      isGateway: (node.c === 0 || node.c === COLS - 1 || node.r === 0 || node.r === ROWS - 1) && (node.c + node.r) % 2 === 0,
      status: 'operational',
    });
  }
  for (const road of roads) {
    road.from = codeByKey.get(road.from);
    road.to = codeByKey.get(road.to);
  }
  return { nodes, roads, intersections };
}

// Block frame: the usable rectangle inside four warped corners.
function blockFrame(nodes, c0, r0, c1, r1, margin) {
  const at = (c, r) => nodes.get(`${c}:${r}`);
  const nw = at(c0, r0);
  const ne = at(c1, r0);
  const se = at(c1, r1);
  const sw = at(c0, r1);
  const u = { x: (ne.x - nw.x + se.x - sw.x) / 2, z: (ne.z - nw.z + se.z - sw.z) / 2 };
  const v = { x: (sw.x - nw.x + se.x - ne.x) / 2, z: (sw.z - nw.z + se.z - ne.z) / 2 };
  const uLength = Math.hypot(u.x, u.z);
  const angle = Math.atan2(u.z, u.x);
  // v projected on the axis perpendicular to u; the skew eats into the usable width.
  const perp = { x: -Math.sin(angle), z: Math.cos(angle) };
  const depth = v.x * perp.x + v.z * perp.z;
  const skew = Math.abs(v.x * Math.cos(angle) + v.z * Math.sin(angle));
  return {
    x: (nw.x + ne.x + se.x + sw.x) / 4,
    z: (nw.z + ne.z + se.z + sw.z) / 4,
    angle,
    w: uLength - margin.w - skew,
    d: depth - margin.d - 6,
    corners: [nw, ne, se, sw].map((p) => [p.x, p.z]),
  };
}

export function generateCity(seed = 'neo-city-1') {
  const random = createRandom(seed);
  const { nodes, roads, intersections } = buildNetwork(random);
  const buildings = [];
  const blocks = [];
  const assets = [];
  const nameUse = new Map();

  const nameFor = (district, suffix) => {
    const base = random.pick(NAMES[district]);
    const n = (nameUse.get(base + suffix) ?? 0) + 1;
    nameUse.set(base + suffix, n);
    return n === 1 ? `${base} ${suffix}` : `${base} ${suffix} ${n}`;
  };

  // Places a building in block-local coordinates (u along the block, v across it).
  const place = (block, frame, spec) => {
    const cos = Math.cos(frame.angle);
    const sin = Math.sin(frame.angle);
    const floors = Math.max(1, Math.round(spec.floors));
    const height = spec.height ?? floors * FLOOR_HEIGHT[spec.type];
    const coverage = spec.coverage ?? 0.82;
    const grossArea = Math.round(spec.w * spec.d * floors * coverage);
    const efficiency = round(random.range(0.55, 0.95), 2);
    const solarChance = { industrial: 0.7, civic: 0.8, school: 0.8, transport: 0.9, residential: 0.4, office: 0.3, retail: 0.4, hotel: 0.3, hospital: 0.6 }[spec.type];
    const roofArea = spec.w * spec.d;
    buildings.push({
      code: `BLD-${pad(buildings.length + 1, 4)}`,
      name: spec.name ?? nameFor(block.district, spec.suffix ?? 'House'),
      type: spec.type,
      service: spec.service ?? null,
      district: block.district,
      block: block.code,
      x: round(frame.x + spec.u * cos - spec.v * sin),
      z: round(frame.z + spec.u * sin + spec.v * cos),
      rotation: round(-frame.angle + (spec.turn ?? 0), 4),
      width: round(spec.w, 1),
      depth: round(spec.d, 1),
      floors,
      height: round(height, 1),
      form: spec.form,
      facade: spec.facade,
      tint: random.pick(TINTS[spec.form === 'house' ? 'house' : spec.facade]),
      seed: random.int(1, 99999),
      grossArea,
      capacity: Math.max(2, Math.round(grossArea / AREA_PER_PERSON[spec.type])),
      yearBuilt: random.int(1962, 2024),
      efficiency,
      solarKw: spec.form !== 'dome' && random.chance(solarChance) ? Math.round(roofArea * random.range(0.05, 0.13)) : 0,
      status: 'operational',
    });
  };

  const layouts = {
    residential(block, frame) {
      if (random.chance(0.52)) {
        const columns = Math.floor(frame.w / 21);
        const lot = frame.w / columns;
        for (const side of [-1, 1]) {
          for (let i = 0; i < columns; i++) {
            if (random.chance(0.06)) continue;
            place(block, frame, {
              type: 'residential', form: 'house', facade: 'punched', suffix: 'House',
              u: -frame.w / 2 + lot * (i + 0.5) + random.range(-1, 1),
              v: side * (frame.d / 2 - 11 + random.range(-1.5, 1.5)),
              w: random.range(11, 15), d: random.range(10, 13), floors: random.int(2, 3), coverage: 0.9,
              turn: side > 0 ? 0 : Math.PI,
            });
          }
        }
        return 'garden';
      }
      const slabs = random.int(3, 4);
      const lot = frame.w / slabs;
      for (let i = 0; i < slabs; i++) {
        place(block, frame, {
          type: 'residential', form: 'slab', facade: 'balcony', suffix: 'Court',
          u: -frame.w / 2 + lot * (i + 0.5), v: random.range(-6, 6),
          w: Math.min(17, lot - 12), d: frame.d * random.range(0.55, 0.82), floors: random.int(5, 11),
        });
      }
      return 'garden';
    },
    downtown(block, frame) {
      const core = 1 - Math.min(1, Math.hypot(frame.x - 20, frame.z + 190) / 330);
      const tower = (u, v, w, d) => {
        const floors = Math.round(18 + core * 34 + random.range(-6, 14));
        const form = random.pick(['setback', 'tower', 'cylinder', 'crown', 'twist', 'setback']);
        const side = Math.min(w, d);
        const round_ = form === 'cylinder' || form === 'twist';
        place(block, frame, {
          type: random.pick(['office', 'office', 'residential', 'residential', 'hotel']),
          form, facade: random.pick(['glass', 'glass', 'ribbon', 'glass']), suffix: 'Tower',
          u, v, w: round_ ? side : w, d: round_ ? side : d, floors, coverage: 0.74,
        });
      };
      if (block.col === 4 && block.row === 2) {
        place(block, frame, { type: 'office', form: 'spire', facade: 'glass', name: 'Neo Spire', u: 0, v: 0, w: 46, d: 46, floors: 72, coverage: 0.62 });
        for (const [u, v] of [[-1, -1], [1, 1]]) {
          place(block, frame, { type: 'retail', form: 'slab', facade: 'civic', suffix: 'Galleria', u: u * (frame.w / 2 - 14), v: v * (frame.d / 2 - 13), w: 28, d: 24, floors: 3 });
        }
        return 'plaza';
      }
      const columns = random.chance(0.6) ? 3 : 2;
      const lotW = frame.w / columns;
      const lotD = frame.d / 2;
      for (let i = 0; i < columns; i++) {
        for (const side of [-1, 1]) {
          const u = -frame.w / 2 + lotW * (i + 0.5);
          const v = side * (lotD / 2);
          if (random.chance(0.66)) tower(u, v, lotW - random.range(9, 15), lotD - random.range(9, 14));
          else {
            place(block, frame, {
              type: random.pick(['retail', 'office', 'hotel']), form: 'slab', facade: random.pick(['ribbon', 'punched', 'civic']),
              suffix: 'House', u, v, w: lotW - 8, d: lotD - 8, floors: random.int(5, 14),
            });
          }
        }
      }
      return 'plaza';
    },
    business(block, frame) {
      const columns = 2;
      const lotW = frame.w / columns;
      const lotD = frame.d / 2;
      for (let i = 0; i < columns; i++) {
        for (const side of [-1, 1]) {
          place(block, frame, {
            type: random.chance(0.82) ? 'office' : 'hotel', form: random.pick(['slab', 'tower', 'crown', 'stepped', 'stepped']),
            facade: random.pick(['glass', 'ribbon', 'ribbon', 'glass']), suffix: 'Center',
            u: -frame.w / 2 + lotW * (i + 0.5), v: side * (lotD / 2),
            w: lotW - random.range(14, 24), d: lotD - random.range(9, 15), floors: random.int(8, 24),
          });
        }
      }
      return 'campus';
    },
    industrial(block, frame) {
      const variant = (block.col + block.row) % 3;
      if (variant === 0) {
        place(block, frame, { type: 'industrial', form: 'sawtooth', facade: 'corrugated', suffix: 'Works', u: -frame.w * 0.12, v: 0, w: frame.w * 0.66, d: frame.d * 0.78, floors: 2 });
        place(block, frame, { type: 'industrial', form: 'stacks', facade: 'corrugated', suffix: 'Plant', u: frame.w * 0.36, v: 0, w: 24, d: frame.d * 0.55, floors: 3 });
      } else if (variant === 1) {
        for (const side of [-1, 1]) {
          place(block, frame, { type: 'industrial', form: 'hall', facade: 'corrugated', suffix: 'Logistics', u: 0, v: side * frame.d * 0.26, w: frame.w * 0.88, d: frame.d * 0.38, floors: 2 });
        }
      } else {
        for (let i = 0; i < 3; i++) {
          place(block, frame, { type: 'industrial', form: 'tank', facade: 'corrugated', suffix: 'Tank', u: -frame.w * 0.32 + i * Math.max(23, frame.w * 0.2), v: -frame.d * 0.24, w: 20, d: 20, floors: 2, height: 15 });
        }
        place(block, frame, { type: 'industrial', form: 'hall', facade: 'corrugated', suffix: 'Mill', u: 0, v: frame.d * 0.22, w: frame.w * 0.84, d: frame.d * 0.4, floors: 2 });
        place(block, frame, { type: 'office', form: 'slab', facade: 'ribbon', suffix: 'Offices', u: frame.w * 0.37, v: -frame.d * 0.24, w: 20, d: 22, floors: 5 });
      }
      return 'yard';
    },
    transport(block, frame) {
      if (block.row === 7) {
        if (block.col === 1) {
          place(block, frame, { type: 'transport', form: 'station', facade: 'glass', name: 'Neo Central Station', u: 0, v: frame.d * 0.14, w: frame.w * 0.96, d: frame.d * 0.62, floors: 3, height: 26 });
          return 'plaza';
        }
        place(block, frame, { type: 'transport', form: 'canopy', facade: 'civic', name: block.col === 0 ? 'West Bus Terminal' : 'East Bus Terminal', u: 0, v: -frame.d * 0.2, w: frame.w * 0.8, d: 26, floors: 1, height: 8 });
        place(block, frame, { type: 'hotel', form: 'slab', facade: 'punched', suffix: 'Hotel', u: 0, v: frame.d * 0.26, w: frame.w * 0.6, d: 20, floors: random.int(7, 12) });
        return 'parking';
      }
      const lotW = frame.w / 3;
      for (let i = 0; i < 3; i++) {
        if (i === 1 && block.col !== 1) continue; // left open for parking
        place(block, frame, {
          type: random.pick(['hotel', 'office', 'retail', 'residential']), form: random.pick(['slab', 'stepped', 'slab']),
          facade: random.pick(['ribbon', 'punched', 'balcony']), suffix: 'House',
          u: -frame.w / 2 + lotW * (i + 0.5), v: random.range(-8, 8), w: lotW - 14, d: frame.d * random.range(0.5, 0.78), floors: random.int(5, 15),
        });
      }
      return block.col === 1 ? 'plaza' : 'parking';
    },
    green(block, frame) {
      const list = block.col === 3
        ? [{ type: 'civic', form: 'museum', facade: 'civic', name: 'Museum of the City', u: -frame.w * 0.24, w: 54, d: 46, floors: 3 }, { type: 'school', form: 'slab', facade: 'punched', name: 'Parkside School', u: frame.w * 0.28, w: 44, d: 26, floors: 3 }]
        : [{ type: 'hospital', service: 'hospital', form: 'cross', facade: 'ribbon', name: 'Neo City General Hospital', u: -frame.w * 0.2, w: 62, d: 56, floors: 9 }, { type: 'civic', form: 'slab', facade: 'civic', name: 'Central Library', u: frame.w * 0.32, w: 34, d: 40, floors: 4 }];
      for (const item of list) place(block, frame, { v: 0, ...item });
      return 'garden';
    },
  };

  for (let r = 0; r < ROWS - 1; r++) {
    if (r === RIVER_ROW) continue;
    for (let c = 0; c < COLS - 1; c++) {
      if (inPark(c, r) && !(c === 3 && r === 5)) continue;
      const park = inPark(c, r);
      const block = { code: `BK-${pad(blocks.length + 1, 2)}`, district: districtOf(c, r), col: c, row: r };
      const frame = blockFrame(nodes, c, r, park ? c + 2 : c + 1, park ? r + 2 : r + 1, { w: 30, d: 30 });
      let ground = 'park';
      if (park) {
        place(block, frame, { type: 'civic', form: 'dome', facade: 'glass', name: 'Glass Conservatory', u: frame.w * 0.3, v: -frame.d * 0.24, w: 44, d: 44, floors: 1, height: 24, coverage: 0.8 });
        place(block, frame, { type: 'civic', form: 'pavilion', facade: 'civic', name: 'Lakeside Pavilion', u: -frame.w * 0.34, v: frame.d * 0.3, w: 26, d: 18, floors: 1, height: 6 });
      } else {
        const kind = DISTRICTS.find((d) => d.code === block.district).kind;
        ground = layouts[kind](block, frame);
      }
      blocks.push({
        code: block.code, district: block.district, ground,
        corners: frame.corners.map(([x, z]) => [round(x), round(z)]),
        x: round(frame.x), z: round(frame.z), angle: round(frame.angle, 4), width: round(frame.w, 1), depth: round(frame.d, 1),
      });
    }
  }

  // Emergency services convert ordinary buildings, one of each kind per side of the river.
  const convert = (district, predicate, patch) => {
    const target = buildings.find((b) => b.district === district && !b.service && predicate(b));
    if (!target) return;
    Object.assign(target, { type: 'civic', facade: 'civic', tint: '#DAD5C8' }, patch);
    target.grossArea = Math.round(target.width * target.depth * target.floors * 0.82);
    target.capacity = Math.round(target.grossArea / AREA_PER_PERSON[target.type]);
  };
  const midRise = (b) => b.form === 'slab' && b.floors <= 14;
  convert('RS', midRise, { name: 'North Fire Station', service: 'fire', floors: 3, height: 14.4 });
  convert('TH', midRise, { name: 'South Fire Station', service: 'fire', floors: 3, height: 14.4 });
  convert('DT', midRise, { name: 'Central Police Headquarters', service: 'police' });
  convert('IN', (b) => b.form === 'slab', { name: 'Eastworks Police Station', service: 'police' });
  convert('BZ', midRise, { name: 'Exchange Medical Center', service: 'hospital', type: 'hospital' });

  for (const road of roads) {
    road.district = nearestDistrict(blocks, (road.a.x + road.b.x) / 2, (road.a.z + road.b.z) / 2);
    assets.push({
      code: `LGT-${road.code.slice(3)}`, type: 'streetlight', name: `Lighting circuit, ${road.name} ${road.code}`, road: road.code,
      district: road.district,
      x: round((road.a.x + road.b.x) / 2), z: round((road.a.z + road.b.z) / 2),
      quantity: Math.max(2, Math.floor(road.length / 32) * 2), status: 'operational',
    });
  }
  const parkNames = ['Central Park', 'Linden Gardens', 'Willow Green', 'Orchard Square', 'Maple Gardens', 'Juniper Green', 'Rowan Square', 'Hazel Gardens', 'Cedar Green', 'Birch Square', 'Elm Gardens', 'Laurel Green', 'Founders Garden', 'Mill Green'];
  const greenBlocks = [...blocks.filter((b) => b.ground === 'park'), ...blocks.filter((b) => b.ground === 'garden')];
  greenBlocks.slice(0, parkNames.length).forEach((block, i) => {
    assets.push({
      code: `PRK-${pad(i + 1, 3)}`, type: 'park', name: parkNames[i], block: block.code, district: block.district,
      x: block.x, z: block.z, quantity: Math.round(block.width * block.depth * (block.ground === 'park' ? 0.94 : 0.42)), status: 'operational',
    });
  });

  return {
    seed,
    name: 'Neo City',
    bounds: { minX: -720, maxX: 720, minZ: -580, maxZ: 570 },
    river: { width: RIVER_WIDTH, path: riverPath() },
    rail: { path: railPath() },
    districts: DISTRICTS.map((d) => describeDistrict(d, blocks, buildings)),
    blocks,
    roads,
    intersections,
    buildings,
    sensors: placeSensors({ random, roads, buildings, blocks }),
    assets,
  };
}

function riverPath() {
  const points = [];
  for (let x = -2200; x <= 2200; x += 40) {
    // Follow the street warp inside the city, then relax into a wider meander.
    const out = Math.max(0, Math.abs(x) - 760);
    const [, z] = warp(x, RIVER_Z);
    points.push([x, round(z + 90 * Math.sin(out / 320) * Math.sign(x || 1))]);
  }
  return points;
}

function railPath() {
  const points = [];
  for (let x = -1800; x <= 1800; x += 40) {
    const [, z] = warp(x, 490);
    points.push([x, round(z + 34 + Math.max(0, Math.abs(x) - 760) * 0.12)]);
  }
  return points;
}

export function nearestDistrict(blocks, x, z) {
  let best = blocks[0];
  let bestDistance = Infinity;
  for (const block of blocks) {
    const d = (block.x - x) ** 2 + (block.z - z) ** 2;
    if (d < bestDistance) [best, bestDistance] = [block, d];
  }
  return best.district;
}

function describeDistrict(district, blocks, buildings) {
  const own = blocks.filter((b) => b.district === district.code);
  const homes = buildings.filter((b) => b.district === district.code && b.type === 'residential');
  const area = own.reduce((sum, b) => sum + b.width * b.depth, 0);
  const share = { park: 0.94, garden: 0.42, campus: 0.2, plaza: 0.1, parking: 0.06, yard: 0.03 };
  return {
    ...district,
    x: round(own.reduce((s, b) => s + b.x, 0) / own.length),
    z: round(own.reduce((s, b) => s + b.z, 0) / own.length),
    areaM2: Math.round(area),
    greenAreaM2: Math.round(own.reduce((s, b) => s + b.width * b.depth * share[b.ground], 0)),
    population: homes.reduce((s, b) => s + b.capacity, 0),
  };
}

function placeSensors({ random, roads, buildings, blocks }) {
  const sensors = [];
  const add = (type, x, z, extra) => {
    const roll = random.next();
    sensors.push({
      code: `SN-${pad(sensors.length + 1, 3)}`, type, x: round(x), z: round(z),
      district: nearestDistrict(blocks, x, z), road: null, building: null,
      bias: round(random.range(-1, 1), 3), status: roll < 0.03 ? 'offline' : roll < 0.07 ? 'degraded' : 'online', ...extra,
    });
  };
  const label = { traffic: 'Traffic counter', air: 'Air quality station', weather: 'Weather mast', noise: 'Noise meter', energy: 'Smart meter', water: 'Water main sensor' };
  roads.forEach((road, i) => {
    if (i % 3 !== 0) return;
    add('traffic', road.a.x * 0.35 + road.b.x * 0.65, road.a.z * 0.35 + road.b.z * 0.65, { road: road.code, name: `${label.traffic}, ${road.name}` });
  });
  blocks.forEach((block, i) => {
    const [x, z] = block.corners[0];
    const inX = x + (block.x - x) * 0.2;
    const inZ = z + (block.z - z) * 0.2;
    if (i % 3 === 0) add('air', inX, inZ, { name: `${label.air} ${block.code}` });
    if (i % 5 === 1) add('weather', inX, inZ, { name: `${label.weather} ${block.code}` });
    if (i % 4 === 2) add('noise', inX, inZ, { name: `${label.noise} ${block.code}` });
    if (i % 4 === 3) add('water', inX, inZ, { name: `${label.water} ${block.code}` });
  });
  [...buildings].sort((a, b) => b.grossArea - a.grossArea).slice(0, 24)
    .forEach((b) => add('energy', b.x, b.z, { building: b.code, name: `${label.energy}, ${b.name}` }));
  return sensors;
}
