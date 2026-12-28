import { EventEmitter } from 'node:events';
import mongoose from 'mongoose';

const Setting = mongoose.model('Setting', new mongoose.Schema({
  _id: { type: String, default: 'runtime' },
  broadcastSeconds: { type: Number, default: 4 },
  readingSeconds: { type: Number, default: 60 },
  alertsEnabled: { type: Boolean, default: true },
}, { versionKey: false }));

export const settingsEvents = new EventEmitter();
export async function getSettings() {
  const doc = (await Setting.findById('runtime').lean()) ?? new Setting().toObject();
  const { _id, ...settings } = doc;
  return settings;
}
export async function updateSettings(changes) {
  await Setting.updateOne({ _id: 'runtime' }, { $set: changes }, { upsert: true, setDefaultsOnInsert: true });
  const settings = await getSettings();
  settingsEvents.emit('changed', settings);
  return settings;
}
