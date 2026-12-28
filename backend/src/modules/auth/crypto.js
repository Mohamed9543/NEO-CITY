import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { hash, verify } from '@node-rs/argon2';
import { env } from '../../config/env.js';

// Argon2id (the library default) with OWASP-recommended cost.
const COST = { memoryCost: 19456, timeCost: 2, parallelism: 1 };
export const hashPassword = (password) => hash(password, COST);
export const verifyPassword = (digest, password) => verify(digest, password).catch(() => false);

export const randomToken = (bytes = 32) => randomBytes(bytes).toString('base64url');
export const sha256 = (value) => createHash('sha256').update(value).digest('hex');
export const hmac = (secret, value) => createHmac('sha256', secret).update(value).digest('base64url');

const key = Buffer.from(env.DATA_ENCRYPTION_KEY, 'hex');
export function encrypt(text) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}
export function decrypt(payload) {
  const raw = Buffer.from(payload, 'base64');
  const decipher = createDecipheriv('aes-256-gcm', key, raw.subarray(0, 12), { authTagLength: 16 });
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([decipher.update(raw.subarray(28)), decipher.final()]).toString('utf8');
}

// TOTP (RFC 6238, SHA-1, 6 digits, 30 s), compatible with standard authenticator apps.
const ALPHABET = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
export function newTotpSecret() {
  return [...randomBytes(32)].map((b) => ALPHABET[b & 31]).join('');
}
function base32Decode(text) {
  let bits = '';
  for (const c of text) bits += ALPHABET.indexOf(c).toString(2).padStart(5, '0');
  return Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
}
export function totp(secret, step = Math.floor(Date.now() / 30000)) {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(step));
  const digest = createHmac('sha1', base32Decode(secret)).update(counter).digest();
  const offset = digest[19] & 15;
  return String((digest.readUInt32BE(offset) & 0x7fffffff) % 1e6).padStart(6, '0');
}
// Returns the matched time step (so callers can refuse replays) or null.
export function matchTotp(secret, code, now = Date.now()) {
  const current = Math.floor(now / 30000);
  return [current, current - 1, current + 1].find((step) => totp(secret, step) === code) ?? null;
}
