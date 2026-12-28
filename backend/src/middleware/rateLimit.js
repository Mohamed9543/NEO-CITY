import { ipKeyGenerator, rateLimit } from 'express-rate-limit';
import { RedisStore } from 'rate-limit-redis';
import { redis } from '../config/redis.js';
import { env } from '../config/env.js';

export function limiter(name, { max, minutes = 1 }) {
  return rateLimit({
    windowMs: minutes * 60e3,
    limit: env.NODE_ENV === 'test' ? max * (Number(process.env.TEST_RATE_FACTOR) || 1) : max,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    keyGenerator: (req) => `${name}:${ipKeyGenerator(req.ip ?? 'unknown')}`,
    ...(redis && { store: new RedisStore({ prefix: 'rl:', sendCommand: (command, ...args) => redis.call(command, ...args) }) }),
    passOnStoreError: true,
    handler: (req, res) => res.status(429).json({ success: false, error: { code: 'RATE_LIMITED', message: 'Too many requests. Wait a moment and try again.' }, requestId: req.id }),
  });
}
