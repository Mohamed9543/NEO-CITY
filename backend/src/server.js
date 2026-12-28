import { createServer } from 'node:http';
import { createApp } from './app.js';
import { connectDatabase, disconnectDatabase } from './config/database.js';
import { env } from './config/env.js';
import { logger } from './config/logger.js';
import { redis } from './config/redis.js';
import { startJobs } from './jobs/index.js';
import { recoverSimulations, stopTracking } from './modules/simulations/simulations.service.js';
import { twin } from './services/twin.js';
import { createSockets } from './sockets/index.js';

const server = createServer(createApp());
const io = createSockets(server);
let stopJobs = () => {};

async function shutdown(signal) {
  logger.info({ signal }, 'shutting down');
  setTimeout(() => process.exit(1), 10e3).unref();
  stopJobs();
  stopTracking();
  await io.close(); // also closes the HTTP server
  await disconnectDatabase();
  redis?.disconnect();
  process.exit(0);
}
for (const signal of ['SIGINT', 'SIGTERM']) process.on(signal, () => shutdown(signal));
process.on('unhandledRejection', (error) => logger.error({ err: error }, 'unhandled rejection'));

try {
  await connectDatabase();
  server.listen(env.PORT, env.HOST, () => logger.info({ host: env.HOST, port: env.PORT }, 'NEO CITY API listening'));
  if (await twin.load()) {
    stopJobs = await startJobs(io);
    await recoverSimulations();
    logger.info('twin ready');
  } else {
    logger.warn('no city in the database: run "npm run seed", then restart');
  }
} catch (error) {
  logger.fatal({ err: error.message }, 'could not start');
  process.exit(1);
}
