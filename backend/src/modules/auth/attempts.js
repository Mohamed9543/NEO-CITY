// Limits password guessing without letting a stranger lock the owner out.
import { ipKeyGenerator } from 'express-rate-limit';
import { AppError } from '../../utils/errors.js';
import { LoginAttempt, Session } from './auth.models.js';
import { sha256 } from './crypto.js';

const WINDOW_MS = 15 * 60e3;
const PER_ADDRESS = 8;
const PER_ACCOUNT = 100; // from all addresses together, against guessing spread over many machines

const addressOf = (ip) => ipKeyGenerator(ip ?? 'unknown'); // one key per IPv6 network, not per address
const keys = (email, ip) => {
  const window = Math.floor(Date.now() / WINDOW_MS);
  return [`${email}|${addressOf(ip)}`, email].map((key) => sha256(`${key}|${window}`));
};
async function count(id) {
  const attempt = await LoginAttempt.findOneAndUpdate({ _id: id }, { $inc: { count: 1 }, $setOnInsert: { expiresAt: new Date(Date.now() + WINDOW_MS) } }, { upsert: true, returnDocument: 'after' });
  return attempt.count;
}
const signedInFrom = async (user, ip) => {
  const sessions = await Session.find({ user: user._id }).select('ip').lean();
  return sessions.some((s) => addressOf(s.ip) === addressOf(ip));
};

// Counts the attempt before the password is checked, so parallel guesses cannot slip through.
// Unknown accounts are counted too: the answer never reveals whether one exists.
export async function admitAttempt(email, ip, user) {
  const [address, account] = keys(email, ip);
  if (await count(address) <= PER_ADDRESS && (await count(account) <= PER_ACCOUNT || (user && await signedInFrom(user, ip)))) return;
  throw new AppError(429, 'TOO_MANY_ATTEMPTS', 'Too many sign-in attempts. Wait 15 minutes, or reset your password.');
}
export const clearAttempts = (email, ip) => LoginAttempt.deleteMany({ _id: { $in: keys(email, ip) } });
