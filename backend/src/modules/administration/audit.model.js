import mongoose from 'mongoose';

const auditSchema = new mongoose.Schema({
  actor: { type: mongoose.Schema.Types.ObjectId, ref: 'User', index: true },
  actorEmail: String,
  action: { type: String, required: true, index: true },
  target: String,
  details: mongoose.Schema.Types.Mixed,
  ip: String,
  requestId: String,
  at: { type: Date, default: Date.now, index: { expireAfterSeconds: 400 * 86400 } },
});
export const AuditLog = mongoose.model('AuditLog', auditSchema);

export function audit(req, action, target, details, actor = req.user) {
  return AuditLog.create({ actor: actor?._id, actorEmail: actor?.email, action, target: target && String(target), details, ip: req.ip, requestId: req.id });
}
