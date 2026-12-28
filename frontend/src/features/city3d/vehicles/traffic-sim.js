import { seeded } from '../utils/random.js';

const LANE_WIDTH = 3.3;
const CAR_GAP = 3.2;
const ACCELERATION = 2.6;
const BRAKING = 5;
const AMBER = 3;

// Which approach has green. Main roads run along their own axis; the split follows the intersection's green share.
export function signalPhase(node, time) {
  if (!node.signalized || node.status !== 'operational') return node.status === 'flashing' ? 'flashing' : 'off';
  const t = (time + node.offset) % node.cycleSeconds;
  const green = node.cycleSeconds * node.greenShare;
  if (t < green - AMBER) return 'x';
  if (t < green) return 'x-amber';
  if (t < node.cycleSeconds - AMBER) return 'z';
  return 'z-amber';
}

// Moves the vehicles you see. Speeds, densities and closures come from the server's model; this only decides where each
// car is between two updates. Cars keep a gap, queue at red lights and turn towards roads that should carry more traffic.
export class TrafficSim {
  constructor(city, { capacity = 600, seed = 7 } = {}) {
    this.random = seeded(seed);
    this.capacity = capacity;
    this.vehicles = [];
    this.scale = 1;
    this.nodes = new Map(city.intersections.map((n) => [n.code, { ...n, offset: ((n.x * 0.07 + n.z * 0.05) % n.cycleSeconds + n.cycleSeconds) % n.cycleSeconds, out: [] }]));
    this.roads = new Map();
    for (const road of city.roads) {
      const [from, to] = [this.nodes.get(road.from), this.nodes.get(road.to)];
      if (!from || !to) continue;
      const entry = { road, target: 0, count: 0, speed: road.speedLimit / 3.6, closed: road.status === 'closed', lanes: [] };
      for (const direction of [0, 1]) for (let index = 0; index < road.lanes; index++) entry.lanes.push(this.#lane(entry, direction ? to : from, direction ? from : to, index));
      this.roads.set(road.code, entry);
    }
  }

  #lane(entry, start, end, index) {
    const length = Math.hypot(end.x - start.x, end.z - start.z);
    const [dx, dz] = [(end.x - start.x) / length, (end.z - start.z) / length];
    const [trimA, trimB] = [start.radius + 3.5, end.radius + 3.5];
    const side = (index + 0.5) * LANE_WIDTH + 0.25; // drive on the right
    const lane = {
      entry, index, start, end, dx, dz, length: Math.max(8, length - trimA - trimB), queue: [], axis: Math.abs(dx) > Math.abs(dz) ? 'x' : 'z',
      x: start.x + dx * trimA - dz * side, z: start.z + dz * trimA + dx * side,
    };
    start.out.push(lane);
    return lane;
  }

  // states: road code -> { vehicles, speed, volume, congestion }
  setStates(states) {
    let total = 0;
    for (const [code, entry] of this.roads) {
      const state = states[code];
      if (!state) continue;
      entry.target = entry.closed ? 0 : state.vehicles;
      entry.speed = Math.max(2.5, state.speed / 3.6);
      total += entry.target;
    }
    // Quiet hours show every vehicle; at the peak each one stands for several.
    this.scale = Math.min(1, this.capacity / Math.max(1, total));
    this.wanted = Math.round(total * this.scale);
  }
  setInfrastructure(city) {
    for (const node of city.intersections) Object.assign(this.nodes.get(node.code) ?? {}, { status: node.status, cycleSeconds: node.cycleSeconds, greenShare: node.greenShare });
    for (const road of city.roads) { const entry = this.roads.get(road.code); if (entry) entry.closed = road.status === 'closed'; }
  }

  #deficit(entry) { return entry.closed ? -1 : entry.target * this.scale - entry.count; }

  #choose(lane) {
    let options = lane.end.out.filter((o) => o.entry !== lane.entry && !o.entry.closed && o.index === Math.min(lane.index, o.entry.road.lanes - 1));
    if (!options.length) options = lane.end.out.filter((o) => o.entry === lane.entry && o.index === lane.index); // dead end: turn round
    const weights = options.map((o) => 0.15 + Math.max(0, this.#deficit(o.entry) * 2 + o.entry.target * this.scale));
    let pick = this.random() * weights.reduce((a, b) => a + b, 0);
    return options.find((_, i) => (pick -= weights[i]) <= 0) ?? options[0];
  }

  #spawn() {
    const entry = [...this.roads.values()].reduce((a, b) => (this.#deficit(b) > this.#deficit(a) ? b : a));
    if (this.#deficit(entry) <= 0) return false;
    const lane = entry.lanes[Math.floor(this.random() * entry.lanes.length)];
    const s = this.random() * lane.length * 0.9;
    if (lane.queue.some((v) => Math.abs(v.s - s) < 11)) return false;
    const large = this.random() < 0.09;
    const vehicle = { lane, s, v: entry.speed, previous: null, turn: 0, next: this.#choose(lane), length: large ? 10.5 : 4.4, large, pace: 0.86 + this.random() * 0.26, tint: this.random(), age: 0, x: 0, z: 0, heading: 0, braking: false };
    lane.queue.push(vehicle);
    lane.queue.sort((a, b) => b.s - a.s);
    entry.count += 1;
    this.vehicles.push(vehicle);
    return true;
  }
  #remove(vehicle) {
    vehicle.lane.queue.splice(vehicle.lane.queue.indexOf(vehicle), 1);
    vehicle.lane.entry.count -= 1;
    this.vehicles.splice(this.vehicles.indexOf(vehicle), 1);
  }

  fill() { for (let i = 0; i < this.wanted * 6 && this.vehicles.length < this.wanted; i++) this.#spawn(); }

  step(dt, time) {
    if (!this.wanted) return;
    for (let i = 0; i < 4 && this.vehicles.length < this.wanted; i++) this.#spawn();
    if (this.vehicles.length > this.wanted) this.#remove(this.vehicles[Math.floor(this.random() * this.vehicles.length)]);
    for (const { lanes } of this.roads.values()) for (const lane of lanes) if (lane.queue.length) this.#advance(lane, dt, time);
  }

  #advance(lane, dt, time) {
    const phase = signalPhase(lane.end, time);
    const go = phase === lane.axis || phase === 'off' || phase === 'flashing';
    for (let i = 0; i < lane.queue.length; i++) {
      const v = lane.queue[i];
      const ahead = lane.queue[i - 1];
      if (v.next.entry.closed) v.next = this.#choose(lane);
      const rear = v.next.queue.at(-1);
      const turn = turnLength(lane, v.next);
      const entering = go && (!rear || rear.s - rear.length > -turn + CAR_GAP);
      let room = ahead ? ahead.s - ahead.length - CAR_GAP - v.s : Infinity;
      if (!entering) room = Math.min(room, lane.length - v.s);
      else if (!ahead && rear) room = Math.min(room, lane.length - v.s + turn + rear.s - rear.length - CAR_GAP);
      const limit = v.s < 0 ? Math.min(lane.entry.speed, 8) : lane.entry.speed;
      const wanted = Math.min(limit * v.pace, Math.sqrt(2 * BRAKING * Math.max(0, room)));
      v.braking = wanted < v.v - 0.4 || (wanted < 0.5 && v.v < 0.5);
      v.v += Math.min(ACCELERATION * dt, Math.max(-BRAKING * 2 * dt, wanted - v.v));
      v.s += Math.max(0, Math.min(v.v * dt, Math.max(0, room)));
      v.age += dt;
      if (v.s >= lane.length && entering && !ahead) {
        lane.queue.shift();
        i -= 1;
        lane.entry.count -= 1;
        Object.assign(v, { previous: lane, lane: v.next, turn, s: v.s - lane.length - turn });
        v.lane.entry.count += 1;
        v.lane.queue.push(v);
        v.next = this.#choose(v.lane);
      }
      place(v);
    }
  }
}

const laneEnd = (lane) => [lane.x + lane.dx * lane.length, lane.z + lane.dz * lane.length];
function turnLength(from, to) {
  const [x, z] = laneEnd(from);
  return Math.max(4, Math.hypot(to.x - x, to.z - z) * 1.1);
}
// Along a lane, or on the curve between two lanes while s is negative.
function place(v) {
  const { lane, previous } = v;
  if (v.s >= 0 || !previous) {
    v.x = lane.x + lane.dx * v.s;
    v.z = lane.z + lane.dz * v.s;
    v.heading = Math.atan2(lane.dx, lane.dz);
    return;
  }
  const t = 1 + v.s / v.turn;
  const [ax, az] = laneEnd(previous);
  const reach = v.turn * 0.4;
  const [bx, bz, cx, cz] = [ax + previous.dx * reach, az + previous.dz * reach, lane.x - lane.dx * reach, lane.z - lane.dz * reach];
  const u = 1 - t;
  v.x = u * u * u * ax + 3 * u * u * t * bx + 3 * u * t * t * cx + t * t * t * lane.x;
  v.z = u * u * u * az + 3 * u * u * t * bz + 3 * u * t * t * cz + t * t * t * lane.z;
  const tx = u * u * (bx - ax) + 2 * u * t * (cx - bx) + t * t * (lane.x - cx);
  const tz = u * u * (bz - az) + 2 * u * t * (cz - bz) + t * t * (lane.z - cz);
  v.heading = Math.atan2(tx, tz);
}
