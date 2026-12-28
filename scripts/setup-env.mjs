// Creates .env with fresh random secrets. Never overwrites an existing file.
import { randomBytes } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';

const target = new URL('../.env', import.meta.url);
if (existsSync(target)) {
  console.log('.env already exists; nothing changed.');
  process.exit(0);
}
const hex = (n) => randomBytes(n).toString('hex');
const secrets = {
  ACCESS_TOKEN_SECRET: hex(32), CSRF_SECRET: hex(32), DATA_ENCRYPTION_KEY: hex(32), SIM_SERVICE_TOKEN: hex(24),
  SEED_PASSWORD: randomBytes(12).toString('base64url'), MONGO_ROOT_PASSWORD: hex(16), REDIS_PASSWORD: hex(16),
};
const text = readFileSync(new URL('../.env.example', import.meta.url), 'utf8')
  .replace(/^([A-Z_]+)=__generated__$/gm, (_, name) => `${name}=${secrets[name]}`);
writeFileSync(target, text, { mode: 0o600 });
console.log('Created .env with new random secrets. Seed account passwords are in SEED_PASSWORD.');
