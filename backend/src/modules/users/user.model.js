import mongoose from 'mongoose';
import { ROLES } from '../../config/permissions.js';

const ALERT_CATEGORIES = ['traffic', 'energy', 'environment', 'sensor', 'infrastructure', 'security'];

const userSchema = new mongoose.Schema({
  email: { type: String, required: true, unique: true, lowercase: true, trim: true },
  name: { type: String, required: true, trim: true },
  passwordHash: { type: String, required: true, select: false },
  role: { type: String, enum: ROLES, default: 'VIEWER', index: true },
  status: { type: String, enum: ['active', 'suspended'], default: 'active' },
  isDemo: { type: Boolean, default: false },
  emailVerifiedAt: Date,
  lastLoginAt: Date,
  failedLogins: { type: Number, default: 0, select: false },
  lockedUntil: { type: Date, select: false },
  mfa: {
    enabled: { type: Boolean, default: false },
    secret: { type: String, select: false },
    pendingSecret: { type: String, select: false },
    lastStep: { type: Number, select: false },
    recoveryHashes: { type: [String], select: false },
  },
  preferences: {
    defaultCity: { type: String, default: 'neo-city' },
    graphics: { type: String, enum: ['auto', 'low', 'medium', 'high', 'ultra'], default: 'auto' },
    reducedMotion: { type: Boolean, default: false },
    units: { type: String, enum: ['metric', 'imperial'], default: 'metric' },
    notifications: {
      enabled: { type: Boolean, default: true },
      minSeverity: { type: String, enum: ['info', 'low', 'medium', 'high', 'critical'], default: 'medium' },
      categories: { type: [{ type: String, enum: ALERT_CATEGORIES }], default: () => [...ALERT_CATEGORIES] },
    },
  },
}, { timestamps: true });

export { ALERT_CATEGORIES };
export const User = mongoose.model('User', userSchema);

export const presentUser = (u) => ({
  id: String(u._id), email: u.email, name: u.name, role: u.role, status: u.status, isDemo: u.isDemo,
  emailVerified: Boolean(u.emailVerifiedAt), mfaEnabled: Boolean(u.mfa?.enabled), lastLoginAt: u.lastLoginAt, createdAt: u.createdAt,
  preferences: u.preferences,
});
