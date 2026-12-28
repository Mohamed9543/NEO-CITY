import { EventEmitter } from 'node:events';
import { randomBytes } from 'node:crypto';
import { can } from '../../config/permissions.js';
import { twin } from '../../services/twin.js';
import { present } from '../../repositories/base.js';
import { User } from '../users/user.model.js';
import { Alert, Notification, SEVERITIES } from './alert.model.js';

export const alertEvents = new EventEmitter();

export async function raiseAlert(input) {
  const rank = SEVERITIES.indexOf(input.severity);
  let alert;
  try {
    alert = await Alert.create({ ...input, rank, code: `AL-${randomBytes(4).toString('hex').toUpperCase()}`, history: [{ action: 'raised', by: 'NEO CITY monitor' }] });
  } catch (error) {
    if (error.code === 11000) return null; // already open
    throw error;
  }
  const users = await User.find({ status: 'active', isDemo: false, 'preferences.notifications.enabled': true, 'preferences.notifications.categories': input.category }).select('role preferences').lean();
  const recipients = users.filter((u) => can(u.role, 'alerts:read') && rank >= SEVERITIES.indexOf(u.preferences.notifications.minSeverity));
  if (recipients.length) {
    await Notification.insertMany(recipients.map((u) => ({ user: u._id, title: alert.title, body: alert.message, severity: alert.severity, link: `/app/alerts?alert=${alert.code}` })));
  }
  alertEvents.emit('alert', present(alert));
  return alert;
}

// Conditions the monitor watches. `clear` is looser than `raise`, so alerts do not flap around a threshold.
function conditions(state) {
  const found = [];
  const { city } = twin;
  for (const r of state.roads) {
    const road = city.roadByCode[r.code];
    const source = { kind: 'road', code: r.code };
    const base = { category: 'traffic', district: r.district, source };
    found.push({ ...base, dedupeKey: `closed:${r.code}`, raise: r.status === 'closed', clear: r.status !== 'closed', severity: road.isBridge ? 'high' : 'medium', title: `${road.name} closed`, message: `${r.code} is closed. Traffic is diverting onto neighbouring roads.` });
    found.push({ ...base, dedupeKey: `congestion:${r.code}`, raise: r.congestion > 0.6, clear: r.congestion < 0.5, severity: r.congestion > 0.75 ? 'high' : 'medium', title: `Heavy congestion on ${road.name}`, message: `Speed is down to ${Math.round(r.speed)} km/h against a limit of ${road.speedLimit} km/h on ${r.code}.` });
  }
  for (const s of city.sensors) {
    found.push({ category: 'sensor', district: s.district, source: { kind: 'sensor', code: s.code }, dedupeKey: `sensor:${s.code}`, raise: s.status === 'offline', clear: s.status !== 'offline', severity: 'low', title: `${s.name} is offline`, message: `${s.code} has stopped reporting. Its measurements are missing from monitoring.` });
  }
  for (const e of state.environment) {
    const name = city.districts.find((d) => d.code === e.district).name;
    found.push({ category: 'environment', district: e.district, source: { kind: 'district', code: e.district }, dedupeKey: `aqi:${e.district}`, raise: e.aqi > 150, clear: e.aqi < 135, severity: e.aqi > 200 ? 'critical' : 'high', title: `Poor air quality in ${name}`, message: `Modelled AQI reached ${e.aqi} (PM2.5 ${e.pm25} µg/m³).` });
  }
  found.push({ category: 'energy', source: { kind: 'city', code: city.slug }, dedupeKey: 'renewables:low', raise: state.energy.renewableRatio < 0.05, clear: state.energy.renewableRatio > 0.08, severity: 'info', title: 'Renewable supply is low', message: `Solar and wind cover ${(state.energy.renewableRatio * 100).toFixed(1)}% of demand.` });
  return found;
}

export async function evaluateAlerts(state = twin.now()) {
  const unresolved = new Set((await Alert.find({ status: { $ne: 'resolved' }, dedupeKey: { $type: 'string' } }).select('dedupeKey').lean()).map((a) => a.dedupeKey));
  // Resolved by a person while the condition still holds: stay quiet until it has cleared once.
  const suppressed = new Set((await Alert.find({ suppressed: true }).select('dedupeKey').lean()).map((a) => a.dedupeKey));
  let raised = 0;
  for (const { raise, clear, ...alert } of conditions(state)) {
    if (clear && suppressed.has(alert.dedupeKey)) await Alert.updateMany({ dedupeKey: alert.dedupeKey }, { suppressed: false });
    if (raise && !unresolved.has(alert.dedupeKey) && !suppressed.has(alert.dedupeKey)) raised += (await raiseAlert(alert)) ? 1 : 0;
    else if (clear && unresolved.has(alert.dedupeKey)) {
      const done = await Alert.findOneAndUpdate({ dedupeKey: alert.dedupeKey, status: { $ne: 'resolved' } }, { status: 'resolved', resolvedAt: new Date(), $push: { history: { action: 'resolved', by: 'NEO CITY monitor', note: 'The condition cleared.' } } }, { returnDocument: 'after' }).lean();
      if (done) alertEvents.emit('alert', present(done));
    }
  }
  return raised;
}
