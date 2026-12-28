import { z } from 'zod';

const flag = (fallback) => z.enum(['true', 'false']).default(fallback).transform((v) => v === 'true');
const optional = z.string().trim().default('');

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  HOST: z.string().default('127.0.0.1'), // 0.0.0.0 inside a container
  PORT: z.coerce.number().int().default(4100),
  APP_URL: z.url().default('http://localhost:5180'),
  CORS_ORIGINS: z.string().default('http://localhost:5180').transform((v) => v.split(',').map((s) => s.trim()).filter(Boolean)),
  TRUST_PROXY: z.coerce.number().int().min(0).max(5).default(0),
  LOG_LEVEL: z.enum(['silent', 'fatal', 'error', 'warn', 'info', 'debug']).default('info'),
  MONGO_URI: z.string().min(1),
  REDIS_URL: optional,
  ACCESS_TOKEN_SECRET: z.string().min(32),
  CSRF_SECRET: z.string().min(32),
  DATA_ENCRYPTION_KEY: z.string().regex(/^[0-9a-f]{64}$/i, 'must be 32 bytes in hex'),
  COOKIE_SECURE: flag('false'),
  REGISTRATION_ENABLED: flag('true'),
  DEMO_MODE: flag('false'),
  JOBS_ENABLED: flag('true'),
  SIM_SERVICE_URL: z.url().default('http://127.0.0.1:8100'),
  SIM_SERVICE_TOKEN: z.string().min(24),
  SMTP_URL: optional,
  MAIL_FROM: z.string().default('NEO CITY <no-reply@neocity.test>'),
  AI_PROVIDER: z.enum(['', 'local', 'anthropic', 'openai']).default(''),
  AI_API_KEY: optional,
  AI_MODEL: optional,
  AI_BASE_URL: optional,
  SEED: z.string().default('neo-city-1'),
  SEED_ADMIN_EMAIL: z.string().default('admin@neocity.test'),
  SEED_PASSWORD: optional,
}).superRefine((env, ctx) => {
  if (env.NODE_ENV === 'production' && !env.COOKIE_SECURE) {
    ctx.addIssue({ code: 'custom', path: ['COOKIE_SECURE'], message: 'must be true in production' });
  }
});

const parsed = schema.safeParse(process.env);
if (!parsed.success) {
  // Names and reasons only: never echo the values.
  const lines = parsed.error.issues.map((i) => `  ${i.path.join('.')}: ${i.message}`).join('\n');
  console.error(`Invalid configuration. Run "node scripts/setup-env.mjs" to create .env.\n${lines}`);
  process.exit(1);
}
export const env = Object.freeze(parsed.data);
export const isProduction = env.NODE_ENV === 'production';
