// Redis is optional: it adds shared rate limits, shared cache and multi-node sockets.
// Nothing durable lives here.
import { Redis } from 'ioredis';
import { env } from './env.js';
import { logger } from './logger.js';

export const redis = env.REDIS_URL ? new Redis(env.REDIS_URL, { maxRetriesPerRequest: 2, lazyConnect: false }) : null;
redis?.on('error', (error) => logger.warn({ err: error.message }, 'redis unavailable'));

const memory = new Map();

// Read-through cache with a TTL in seconds. Falls back to process memory without Redis.
export async function cached(key, ttl, load) {
  if (redis?.status === 'ready') {
    const hit = await redis.get(`cache:${key}`).catch(() => null);
    if (hit) return JSON.parse(hit);
    const value = await load();
    await redis.set(`cache:${key}`, JSON.stringify(value), 'EX', ttl).catch(() => {});
    return value;
  }
  const hit = memory.get(key);
  if (hit && hit.expires > Date.now()) return hit.value;
  const value = await load();
  memory.set(key, { value, expires: Date.now() + ttl * 1000 });
  return value;
}

export async function dropCache(key) {
  memory.delete(key);
  await redis?.del(`cache:${key}`).catch(() => {});
}
