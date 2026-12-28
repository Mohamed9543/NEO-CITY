import os from 'node:os';
import { z } from 'zod';
import { env } from '../../config/env.js';
import { databaseReady } from '../../config/database.js';
import { canManageRole, PERMISSIONS, ROLE_PERMISSIONS, ROLES } from '../../config/permissions.js';
import { redis } from '../../config/redis.js';
import { paginate, searchPattern } from '../../repositories/base.js';
import { mailerMode } from '../../services/mailer.js';
import { badRequest, conflict, forbidden, notFound } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { email, idParams, pageQuery, password, personName, search } from '../../utils/schemas.js';
import { Session } from '../auth/auth.models.js';
import { hashPassword } from '../auth/crypto.js';
import { revokeSessions } from '../auth/tokens.js';
import { aiStatus } from '../ai/ai.service.js';
import { simulationHealth } from '../simulations/simulations.service.js';
import { presentUser, User } from '../users/user.model.js';
import { audit, AuditLog } from './audit.model.js';
import { getSettings, updateSettings } from './settings.js';

const role = z.enum(ROLES);

async function target(req) {
  const user = await User.findById(req.input.params.id);
  if (!user) throw notFound('User');
  if (!canManageRole(req.user.role, user.role)) throw forbidden('Only a super admin can change administrators.');
  if (String(user._id) === String(req.user._id)) throw badRequest('Use Settings to change your own account.');
  return user;
}

export async function systemHealth() {
  const simulation = await simulationHealth().then((h) => ({ status: 'up', version: h.version, activeRuns: h.activeRuns }), () => ({ status: 'down' }));
  return {
    api: { status: 'up', uptimeSeconds: Math.round(process.uptime()), memoryMb: Math.round(process.memoryUsage().rss / 1048576), node: process.version, load: os.loadavg()[0] },
    database: { status: databaseReady() ? 'up' : 'down' },
    redis: { status: redis ? (redis.status === 'ready' ? 'up' : 'down') : 'not configured' },
    simulation,
    ai: aiStatus(),
    mail: { status: mailerMode === 'smtp' ? 'up' : 'not configured' },
  };
}

export default defineRoutes('/admin', 'Administration', [
  {
    method: 'get', path: '/users', permission: 'admin:users', summary: 'Search users', query: z.object({ ...pageQuery, q: search, role: role.optional(), status: z.enum(['active', 'suspended']).optional() }),
    handler: (req) => {
      const { page, limit, q, role: r, status } = req.input.query;
      const filter = { ...(r && { role: r }), ...(status && { status }) };
      if (q) filter.$or = [{ name: searchPattern(q) }, { email: searchPattern(q) }];
      return paginate(User, filter, { page, limit, sort: { createdAt: 1 }, map: presentUser });
    },
  },
  {
    method: 'post', path: '/users', permission: 'admin:users', status: 201, summary: 'Create a user', body: z.object({ email, name: personName, password, role }),
    handler: async (req) => {
      const body = req.input.body;
      if (!canManageRole(req.user.role, body.role)) throw forbidden('Only a super admin can create administrators.');
      if (await User.exists({ email: body.email })) throw conflict('An account with this email already exists.');
      const user = await User.create({ email: body.email, name: body.name, role: body.role, passwordHash: await hashPassword(body.password), emailVerifiedAt: new Date() });
      await audit(req, 'user.created', user.email, { role: user.role });
      return presentUser(user);
    },
  },
  {
    method: 'patch', path: '/users/:id', permission: 'admin:users', summary: 'Change role, status or name', params: idParams, body: z.object({ name: personName, role, status: z.enum(['active', 'suspended']) }).partial().refine((b) => Object.keys(b).length, 'Nothing to change.'),
    handler: async (req) => {
      const user = await target(req);
      const changes = req.input.body;
      if (changes.role && !canManageRole(req.user.role, changes.role)) throw forbidden('Only a super admin can create administrators.');
      if (user.isDemo && changes.role && changes.role !== 'VIEWER') throw badRequest('The shared demo account must stay a viewer.');
      Object.assign(user, changes);
      await user.save();
      if (changes.role || changes.status === 'suspended') await revokeSessions({ user: user._id }, 'account-changed');
      await audit(req, 'user.updated', user.email, changes);
      return presentUser(user);
    },
  },
  { method: 'post', path: '/users/:id/revoke-sessions', permission: 'admin:users', summary: 'Sign a user out everywhere', params: idParams, handler: async (req) => { const user = await target(req); const revoked = await revokeSessions({ user: user._id }, 'revoked-by-admin'); await audit(req, 'user.sessions_revoked', user.email, { revoked }); return { revoked }; } },
  { method: 'get', path: '/roles', permission: 'admin:users', summary: 'Roles and their permissions', handler: async () => {
    const counts = await User.aggregate([{ $group: { _id: '$role', count: { $sum: 1 } } }]);
    return { permissions: PERMISSIONS, roles: ROLES.map((r) => ({ role: r, permissions: ROLE_PERMISSIONS[r], users: counts.find((c) => c._id === r)?.count ?? 0 })) };
  } },
  {
    method: 'get', path: '/audit-logs', permission: 'admin:audit', summary: 'Search the audit log', query: z.object({ ...pageQuery, q: search, action: z.string().max(60).regex(/^[a-z_.]+$/).optional() }),
    handler: (req) => {
      const { page, limit, q, action } = req.input.query;
      const filter = action ? { action: { $regex: `^${action.replaceAll('.', '\\.')}` } } : {};
      if (q) filter.$or = [{ actorEmail: searchPattern(q) }, { target: searchPattern(q) }, { action: searchPattern(q) }];
      return paginate(AuditLog, filter, { page, limit, sort: { at: -1 } });
    },
  },
  { method: 'get', path: '/health', permission: 'admin:users', summary: 'Dependency health', handler: async () => ({ ...(await systemHealth()), activeSessions: await Session.countDocuments({ revokedAt: null, expiresAt: { $gt: new Date() } }) }) },
  { method: 'get', path: '/settings', permission: 'admin:system', summary: 'Runtime configuration', handler: async () => ({ settings: await getSettings(), environment: { mode: env.NODE_ENV, registration: env.REGISTRATION_ENABLED, demo: env.DEMO_MODE, secureCookies: env.COOKIE_SECURE, mail: mailerMode, ai: aiStatus() } }) },
  {
    method: 'patch', path: '/settings', permission: 'admin:system', summary: 'Change runtime configuration', body: z.object({ broadcastSeconds: z.number().int().min(2).max(60), readingSeconds: z.number().int().min(30).max(900), alertsEnabled: z.boolean() }).partial(),
    handler: async (req) => { const settings = await updateSettings(req.input.body); await audit(req, 'system.settings_changed', 'settings', req.input.body); return settings; },
  },
]);
