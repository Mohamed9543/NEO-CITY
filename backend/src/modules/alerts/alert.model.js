import mongoose from 'mongoose';
import { ALERT_CATEGORIES } from '../users/user.model.js';

export const SEVERITIES = ['info', 'low', 'medium', 'high', 'critical'];

const alertSchema = new mongoose.Schema({
  code: { type: String, required: true, unique: true },
  category: { type: String, enum: ALERT_CATEGORIES, required: true },
  severity: { type: String, enum: SEVERITIES, required: true },
  rank: { type: Number, required: true }, // index of the severity, so the database can sort by it
  title: { type: String, required: true },
  message: String,
  district: String,
  source: { kind: String, code: String }, // what to focus in the 3D city
  dedupeKey: String,
  suppressed: { type: Boolean, default: false }, // resolved by hand while the condition still held
  status: { type: String, enum: ['open', 'acknowledged', 'resolved'], default: 'open' },
  assignee: { type: mongoose.Schema.Types.ObjectId, ref: 'User', default: null },
  resolvedAt: Date,
  history: [new mongoose.Schema({ action: String, by: String, note: String, at: { type: Date, default: Date.now } }, { _id: false })],
}, { timestamps: true });
alertSchema.index({ status: 1, rank: -1, createdAt: -1 });
// At most one unresolved alert per condition.
alertSchema.index({ dedupeKey: 1 }, { unique: true, partialFilterExpression: { dedupeKey: { $type: 'string' }, status: { $in: ['open', 'acknowledged'] } } });
export const Alert = mongoose.model('Alert', alertSchema);

const notificationSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, required: true },
  title: String, body: String, severity: String, link: String, readAt: { type: Date, default: null },
  createdAt: { type: Date, default: Date.now, index: { expireAfterSeconds: 30 * 86400 } },
});
notificationSchema.index({ user: 1, readAt: 1, createdAt: -1 });
export const Notification = mongoose.model('Notification', notificationSchema);
