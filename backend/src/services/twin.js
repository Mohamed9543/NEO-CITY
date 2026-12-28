// The digital twin: an in-memory, indexed copy of the city plus its current modelled state.
// MongoDB stays the source of truth; every infrastructure write calls `reload`.
import { EventEmitter } from 'node:events';
import { cityState, indexCity, sensorValue, SENSOR_UNITS } from '../city/model.js';
import { Asset, Building, City, District, Intersection, Road, Sensor } from '../modules/cities/city.models.js';
import { present } from '../repositories/base.js';
import { unavailable } from '../utils/errors.js';

class Twin extends EventEmitter {
  city = null;
  #state = null;

  async load() {
    const doc = await City.findOne().sort({ createdAt: 1 }).lean();
    if (!doc) return (this.city = null);
    const filter = { city: doc._id, status: { $ne: 'archived' } };
    const [districts, buildings, roads, intersections, sensors, assets] = await Promise.all([
      District.find({ city: doc._id }).sort({ code: 1 }).lean(),
      ...[Building, Road, Intersection, Sensor, Asset].map((m) => m.find(filter).sort({ code: 1 }).select('-createdAt -updatedAt').lean()),
    ]);
    const lists = Object.fromEntries(Object.entries({ districts, buildings, roads, intersections, sensors, assets }).map(([k, v]) => [k, v.map(present)]));
    this.city = indexCity({ ...present(doc), _id: doc._id, ...lists });
    this.#state = null;
    return this.city;
  }

  // Call after any infrastructure change: refreshes memory and tells connected clients to refetch.
  async reload(change) {
    if (this.city) await City.updateOne({ _id: this.city._id }, { $inc: { revision: 1 } });
    await this.load();
    this.emit('changed', { revision: this.city?.revision, ...change });
  }

  require() {
    if (!this.city) throw unavailable('The city has not been seeded yet. Run "npm run seed".', 'CITY_MISSING');
    return this.city;
  }

  // The state is a pure function of time, so a short memo is all the caching it needs.
  now() {
    const city = this.require();
    if (!this.#state || Date.now() - this.#state.at.getTime() > 2500) this.#state = cityState(city, new Date());
    return this.#state;
  }

  sensorSnapshot(state = this.now()) {
    return this.require().sensors.map((s) => ({ code: s.code, status: s.status, value: sensorValue(this.city, s, state), unit: SENSOR_UNITS[s.type], at: state.at }));
  }
}

export const twin = new Twin();
