import { randomInt } from 'node:crypto';
import QRCode from 'qrcode';
import { env } from '../../config/env.js';
import { logger } from '../../config/logger.js';
import { sendMail } from '../../services/mailer.js';
import { AppError, badRequest, forbidden, notFound, unauthorized } from '../../utils/errors.js';
import { audit } from '../administration/audit.model.js';
import { User } from '../users/user.model.js';
import { admitAttempt, clearAttempts } from './attempts.js';
import { AuthToken } from './auth.models.js';
import { decrypt, encrypt, hashPassword, matchTotp, newTotpSecret, randomToken, sha256, verifyPassword } from './crypto.js';
import { revokeSessions, startSession } from './tokens.js';

const SECRET_FIELDS = '+passwordHash +mfa.secret +mfa.pendingSecret +mfa.lastStep +mfa.recoveryHashes';
const INVALID = 'The email or password is not correct.';
// Verified against when the account does not exist, so timing does not reveal which emails are registered.
const decoyHash = hashPassword(randomToken());

// Replies must not wait for this work: how long it takes would reveal whether the account exists.
const inBackground = (work) => { work.catch((error) => logger.error({ err: error.message }, 'email not sent')); };

async function issueToken(user, purpose, hours) {
  const token = randomToken();
  await AuthToken.deleteMany({ user: user._id, purpose });
  await AuthToken.create({ user: user._id, purpose, hash: sha256(token), expiresAt: new Date(Date.now() + hours * 3600e3) });
  return token;
}
async function spendToken(token, purpose) {
  const record = await AuthToken.findOneAndDelete({ hash: sha256(token), purpose, expiresAt: { $gt: new Date() } });
  if (!record) throw badRequest('This link has expired or was already used. Request a new one.');
  return record.user;
}

export async function sendVerification(user) {
  const token = await issueToken(user, 'verify-email', 24);
  await sendMail({ to: user.email, subject: 'Verify your NEO CITY email', text: `Confirm your address:\n${env.APP_URL}/verify-email#token=${token}\n\nThe link works once and expires in 24 hours.` });
}

export async function register({ email, name, password }) {
  if (!env.REGISTRATION_ENABLED) throw forbidden('Registration is closed. Ask an administrator for an account.', 'REGISTRATION_CLOSED');
  const passwordHash = await hashPassword(password);
  // One operation and an identical response either way, so this endpoint cannot be used to discover accounts.
  const { value: user, lastErrorObject } = await User.findOneAndUpdate({ email }, { $setOnInsert: { name, passwordHash, role: 'VIEWER' } }, { upsert: true, returnDocument: 'after', runValidators: true, includeResultMetadata: true });
  if (lastErrorObject.updatedExisting) {
    inBackground(sendMail({ to: email, subject: 'You already have a NEO CITY account', text: `Someone tried to register with this address. Sign in or reset your password at ${env.APP_URL}/login` }));
    return;
  }
  inBackground(sendVerification(user));
}

async function verifySecondFactor(user, code) {
  const step = /^\d{6}$/.test(code) ? matchTotp(decrypt(user.mfa.secret), code) : null;
  if (step !== null) {
    // Conditional update refuses a code that was already used, even by a parallel request.
    const used = await User.updateOne({ _id: user._id, $or: [{ 'mfa.lastStep': { $lt: step } }, { 'mfa.lastStep': null }] }, { 'mfa.lastStep': step });
    return used.modifiedCount === 1;
  }
  const digest = sha256(code.replace(/\s/g, '').toLowerCase());
  const spent = await User.updateOne({ _id: user._id, 'mfa.recoveryHashes': digest }, { $pull: { 'mfa.recoveryHashes': digest } });
  return spent.modifiedCount === 1;
}

export async function login(req, res, { email, password, code }) {
  const user = await User.findOne({ email }).select(SECRET_FIELDS);
  const fail = (reason) => audit(req, 'auth.login_failed', email, { reason }, user);
  await admitAttempt(email, req.ip, user).catch(async (error) => {
    await fail('throttled');
    throw error;
  });
  const valid = await verifyPassword(user?.passwordHash ?? (await decoyHash), password);
  if (!user || !valid) {
    await fail('credentials');
    throw unauthorized(INVALID, 'INVALID_CREDENTIALS');
  }
  if (user.status !== 'active') throw forbidden('This account is suspended. Contact an administrator.', 'ACCOUNT_SUSPENDED');
  if (!user.emailVerifiedAt) {
    inBackground(sendVerification(user));
    throw forbidden('Verify your email first. We sent you a new link.', 'EMAIL_UNVERIFIED');
  }
  if (user.mfa.enabled) {
    if (!code) throw new AppError(401, 'MFA_REQUIRED', 'Enter the code from your authenticator app.');
    if (!(await verifySecondFactor(user, code))) {
      await fail('mfa');
      throw unauthorized('That code is not valid. Try the next one your app shows.', 'MFA_INVALID');
    }
  }
  await User.updateOne({ _id: user._id }, { lastLoginAt: new Date() });
  await clearAttempts(email, req.ip);
  await startSession(req, res, user);
  await audit(req, 'auth.login', user.email, undefined, user);
  return user;
}

export async function demoLogin(req, res) {
  if (!env.DEMO_MODE) throw notFound('Demo');
  const user = await User.findOne({ isDemo: true, status: 'active' });
  if (!user) throw notFound('Demo account');
  await startSession(req, res, user);
  return user;
}

async function sendReset(email) {
  const user = await User.findOne({ email, status: 'active', isDemo: false });
  if (!user) return;
  const token = await issueToken(user, 'reset-password', 1);
  await sendMail({ to: email, subject: 'Reset your NEO CITY password', text: `Choose a new password:\n${env.APP_URL}/reset-password#token=${token}\n\nThe link works once and expires in 1 hour. Ignore this message if you did not ask for it.` });
}
export const requestReset = (email) => inBackground(sendReset(email));

export async function resetPassword(req, { token, password }) {
  const userId = await spendToken(token, 'reset-password');
  // Receiving the reset link proves control of the mailbox.
  const user = await User.findByIdAndUpdate(userId, [{ $set: { passwordHash: { $literal: await hashPassword(password) }, emailVerifiedAt: { $ifNull: ['$emailVerifiedAt', '$$NOW'] } } }], { updatePipeline: true });
  await revokeSessions({ user: userId }, 'password-reset');
  if (user) await clearAttempts(user.email, req.ip);
  await audit(req, 'auth.password_reset', user?.email, undefined, user);
}

export async function verifyEmail(token) {
  await User.updateOne({ _id: await spendToken(token, 'verify-email') }, { emailVerifiedAt: new Date() });
}

async function withPassword(userId, password) {
  const user = await User.findById(userId).select(SECRET_FIELDS);
  if (user.isDemo) throw forbidden('The shared demo account cannot be changed.', 'DEMO_ACCOUNT');
  if (!(await verifyPassword(user.passwordHash, password))) throw badRequest('Your current password is not correct.');
  return user;
}

export async function changePassword(req, { currentPassword, password }) {
  const user = await withPassword(req.user._id, currentPassword);
  await User.updateOne({ _id: user._id }, { passwordHash: await hashPassword(password) });
  await revokeSessions({ user: user._id, _id: { $ne: req.session._id } }, 'password-changed');
  await audit(req, 'auth.password_changed', user.email);
}

export async function beginMfa(req, { password }) {
  const user = await withPassword(req.user._id, password);
  if (user.mfa.enabled) throw badRequest('Two-step verification is already on.');
  const secret = newTotpSecret();
  await User.updateOne({ _id: user._id }, { 'mfa.pendingSecret': encrypt(secret) });
  const uri = `otpauth://totp/${encodeURIComponent(`NEO CITY:${user.email}`)}?secret=${secret}&issuer=NEO%20CITY`;
  return { secret, qr: await QRCode.toDataURL(uri, { margin: 1, width: 220 }) };
}

export async function enableMfa(req, { code }) {
  const user = await User.findById(req.user._id).select(SECRET_FIELDS);
  if (!user.mfa.pendingSecret) throw badRequest('Start the setup again.');
  const step = matchTotp(decrypt(user.mfa.pendingSecret), code);
  if (step === null) throw badRequest('That code is not valid. Check the time on your phone and try again.');
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const recoveryCodes = Array.from({ length: 8 }, () => Array.from({ length: 12 }, (_, i) => (i === 6 ? '-' : '') + letters[randomInt(letters.length)]).join(''));
  await User.updateOne({ _id: user._id }, {
    'mfa.enabled': true, 'mfa.secret': user.mfa.pendingSecret, 'mfa.lastStep': step, 'mfa.recoveryHashes': recoveryCodes.map(sha256), $unset: { 'mfa.pendingSecret': 1 },
  });
  await revokeSessions({ user: user._id, _id: { $ne: req.session._id } }, 'mfa-enabled');
  await audit(req, 'auth.mfa_enabled', user.email);
  return { recoveryCodes };
}

export async function disableMfa(req, { password }) {
  const user = await withPassword(req.user._id, password);
  await User.updateOne({ _id: user._id }, { $set: { 'mfa.enabled': false }, $unset: { 'mfa.secret': 1, 'mfa.pendingSecret': 1, 'mfa.lastStep': 1, 'mfa.recoveryHashes': 1 } });
  await audit(req, 'auth.mfa_disabled', user.email);
}
