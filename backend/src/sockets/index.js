import { parse as parseCookie } from 'cookie';
import { createAdapter } from '@socket.io/redis-adapter';
import { Server } from 'socket.io';
import { z } from 'zod';
import { env } from '../config/env.js';
import { logger } from '../config/logger.js';
import { can } from '../config/permissions.js';
import { redis } from '../config/redis.js';
import { alertEvents } from '../modules/alerts/alerts.service.js';
import { onSessionsRevoked, resolveSession } from '../modules/auth/tokens.js';
import { simulationEvents } from '../modules/simulations/simulations.service.js';
import { twin } from '../services/twin.js';

const CHANNELS = { telemetry: 'telemetry:read', sensors: 'telemetry:read', alerts: 'alerts:read', simulation: 'simulations:read' };
const subscription = z.object({ channel: z.enum(Object.keys(CHANNELS)), id: z.string().regex(/^[0-9a-f]{24}$/).optional() })
  .refine((s) => s.channel !== 'simulation' || s.id, 'A simulation id is required');
const roomOf = ({ channel, id }) => (channel === 'simulation' ? `simulation:${id}` : channel);

// Allows `max` events per window and reports when a client exceeds it.
function budget(max, windowMs) {
  let used = 0;
  let resets = Date.now() + windowMs;
  return () => {
    if (Date.now() > resets) [used, resets] = [0, Date.now() + windowMs];
    return ++used <= max;
  };
}

export function createSockets(httpServer) {
  const io = new Server(httpServer, {
    path: '/socket.io', serveClient: false, maxHttpBufferSize: 10e3, transports: ['websocket', 'polling'],
    cors: { origin: env.CORS_ORIGINS, credentials: true },
    // CORS does not cover WebSocket upgrades, so the origin is checked here for every transport.
    allowRequest: (req, done) => done(null, !req.headers.origin || env.CORS_ORIGINS.includes(req.headers.origin)),
  });
  if (redis) io.adapter(createAdapter(redis.duplicate(), redis.duplicate()));

  io.use(async (socket, next) => {
    try {
      const { user, session } = await resolveSession(parseCookie(socket.handshake.headers.cookie ?? '').nc_at);
      socket.data = { userId: String(user._id), role: user.role, sessionId: String(session._id) };
      next();
    } catch {
      next(new Error('UNAUTHENTICATED'));
    }
  });

  io.on('connection', (socket) => {
    socket.join(`session:${socket.data.sessionId}`);
    const allowed = budget(30, 10e3);
    const handle = (action) => (payload, reply) => {
      const answer = typeof reply === 'function' ? reply : () => {};
      if (!allowed()) return answer({ ok: false, error: 'RATE_LIMITED' });
      const parsed = subscription.safeParse(payload);
      if (!parsed.success) return answer({ ok: false, error: 'INVALID' });
      if (!can(socket.data.role, CHANNELS[parsed.data.channel])) return answer({ ok: false, error: 'FORBIDDEN' });
      action(roomOf(parsed.data));
      answer({ ok: true });
    };
    socket.on('subscribe', handle((room) => socket.join(room)));
    socket.on('unsubscribe', handle((room) => socket.leave(room)));
  });

  // Signing out, losing a role or being suspended ends live updates at once.
  onSessionsRevoked((ids) => ids.forEach((id) => io.in(`session:${id}`).disconnectSockets(true)));

  twin.on('changed', (change) => io.to('telemetry').emit('city:changed', change));
  alertEvents.on('alert', (alert) => io.to('alerts').emit('alert', alert));
  simulationEvents.on('progress', (update) => io.to(`simulation:${update.id}`).emit('simulation:progress', update));
  simulationEvents.on('finished', (simulation) => io.to(`simulation:${simulation.id}`).emit('simulation:finished', simulation));
  io.engine.on('connection_error', (error) => logger.debug({ code: error.code }, 'socket refused'));
  return io;
}

export function broadcast(io) {
  const state = twin.now();
  io.to('telemetry').emit('telemetry', {
    at: state.at, weather: state.weather, traffic: state.traffic,
    energy: { demandKw: state.energy.demandKw, solarKw: state.energy.solarKw, renewableRatio: state.energy.renewableRatio },
    air: state.air, roads: state.roads.map((r) => [r.code, r.congestion, r.speed, r.vehicles, r.volume]),
  });
  io.to('sensors').emit('sensors', { at: state.at, readings: twin.sensorSnapshot(state).map((s) => [s.code, s.value, s.status]) });
}
