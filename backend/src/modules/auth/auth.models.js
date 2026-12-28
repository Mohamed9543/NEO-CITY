import mongoose from 'mongoose';

const sessionSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  refreshHash: { type: String, required: true },
  previousHash: String,
  rotatedAt: { type: Date, default: Date.now },
  userAgent: String,
  ip: String,
  lastSeenAt: { type: Date, default: Date.now },
  revokedAt: Date,
  revokedReason: String,
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });

const authTokenSchema = new mongoose.Schema({
  user: { type: mongoose.Schema.Types.ObjectId, ref: 'User', required: true, index: true },
  purpose: { type: String, enum: ['verify-email', 'reset-password'], required: true },
  hash: { type: String, required: true, unique: true },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { timestamps: true });

// Password attempts per 15-minute window; the id names the account, address and window (see attempts.js).
const loginAttemptSchema = new mongoose.Schema({
  _id: String,
  count: { type: Number, default: 0 },
  expiresAt: { type: Date, required: true, index: { expireAfterSeconds: 0 } },
}, { versionKey: false });

export const Session = mongoose.model('Session', sessionSchema);
export const AuthToken = mongoose.model('AuthToken', authTokenSchema);
export const LoginAttempt = mongoose.model('LoginAttempt', loginAttemptSchema);
