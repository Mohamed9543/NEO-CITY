// Every worker gets its own database, so files run in parallel and never touch the development data.
import { randomBytes } from 'node:crypto';

const secret = () => randomBytes(32).toString('hex');
Object.assign(process.env, {
  NODE_ENV: 'test', LOG_LEVEL: 'silent', MONGO_URI: `${process.env.TEST_MONGO_URL ?? 'mongodb://127.0.0.1:27017'}/neocity_test_${process.env.VITEST_POOL_ID}`,
  ACCESS_TOKEN_SECRET: secret(), CSRF_SECRET: secret(), DATA_ENCRYPTION_KEY: secret(), SIM_SERVICE_TOKEN: secret(),
  SEED_PASSWORD: secret(), SEED_ADMIN_EMAIL: 'admin@neocity.test', DEMO_MODE: 'true', JOBS_ENABLED: 'false', AI_PROVIDER: 'local', REDIS_URL: '', SMTP_URL: '', TEST_RATE_FACTOR: '1000', TRUST_PROXY: '1',
});
