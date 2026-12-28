import { z } from 'zod';
import { env } from '../../config/env.js';
import { ROLE_PERMISSIONS } from '../../config/permissions.js';
import { notFound } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { email, idParams, password, personName } from '../../utils/schemas.js';
import { audit } from '../administration/audit.model.js';
import { presentUser } from '../users/user.model.js';
import { Session } from './auth.models.js';
import * as service from './auth.service.js';
import { clearCookies, resolveSession, revokeSessions, rotateSession } from './tokens.js';

const token = z.string().min(20).max(100);
const currentPassword = z.string().min(1, 'Enter your password.').max(128);
const me = (user) => ({ user: { ...presentUser(user), permissions: ROLE_PERMISSIONS[user.role] } });
const slow = { max: 10, minutes: 1 };

export default defineRoutes('/auth', 'Authentication', [
  { method: 'get', path: '/options', public: true, summary: 'Which sign-in options are enabled', handler: () => ({ registration: env.REGISTRATION_ENABLED, demo: env.DEMO_MODE }) },
  { method: 'post', path: '/register', public: true, limit: { max: 5, minutes: 10 }, status: 202, summary: 'Create an account', body: z.object({ email, name: personName, password }), handler: async (req) => { await service.register(req.input.body); return { message: 'Check your inbox to verify your email.' }; } },
  { method: 'post', path: '/login', public: true, limit: slow, summary: 'Sign in', body: z.object({ email, password: currentPassword, code: z.string().trim().max(20).optional() }), handler: async (req, res) => me(await service.login(req, res, req.input.body)) },
  { method: 'post', path: '/demo', public: true, limit: slow, summary: 'Start a read-only demo session', handler: async (req, res) => me(await service.demoLogin(req, res)) },
  { method: 'post', path: '/refresh', public: true, limit: { max: 60 }, summary: 'Rotate the refresh token', handler: async (req, res) => { await rotateSession(req, res); return null; } },
  {
    method: 'post', path: '/logout', public: true, limit: { max: 30 }, summary: 'End the current session',
    handler: async (req, res) => {
      const current = await resolveSession(req.cookies?.nc_at).catch(() => null);
      const id = current?.session._id ?? String(req.cookies?.nc_rt ?? '').match(/^[0-9a-f]{24}(?=\.)/)?.[0];
      if (id) await revokeSessions({ _id: id }, 'logout');
      clearCookies(res);
      return null;
    },
  },
  { method: 'post', path: '/forgot-password', public: true, limit: { max: 5, minutes: 10 }, status: 202, summary: 'Request a reset link', body: z.object({ email }), handler: async (req) => { await service.requestReset(req.input.body.email); return { message: 'If that account exists, a reset link is on its way.' }; } },
  { method: 'post', path: '/reset-password', public: true, limit: slow, summary: 'Set a new password with a reset token', body: z.object({ token, password }), handler: async (req) => { await service.resetPassword(req, req.input.body); return null; } },
  { method: 'post', path: '/verify-email', public: true, limit: slow, summary: 'Confirm an email address', body: z.object({ token }), handler: async (req) => { await service.verifyEmail(req.input.body.token); return null; } },
  { method: 'get', path: '/me', authenticated: true, summary: 'Current user and permissions', handler: (req) => me(req.user) },
  {
    method: 'get', path: '/sessions', authenticated: true, summary: 'Active sessions',
    handler: async (req) => {
      const sessions = await Session.find({ user: req.user._id, revokedAt: null, expiresAt: { $gt: new Date() } }).sort({ lastSeenAt: -1 }).limit(50).lean();
      return sessions.map((s) => ({ id: String(s._id), userAgent: s.userAgent, ip: s.ip, createdAt: s.createdAt, lastSeenAt: s.lastSeenAt, current: String(s._id) === String(req.session._id) }));
    },
  },
  {
    method: 'delete', path: '/sessions/:id', authenticated: true, summary: 'Revoke one of your sessions', params: idParams,
    handler: async (req) => {
      const count = await revokeSessions({ _id: req.input.params.id, user: req.user._id }, 'revoked-by-user');
      if (!count) throw notFound('Session');
      await audit(req, 'auth.session_revoked', req.input.params.id);
      return null;
    },
  },
  { method: 'post', path: '/change-password', authenticated: true, limit: slow, summary: 'Change your password', body: z.object({ currentPassword, password }), handler: async (req) => { await service.changePassword(req, req.input.body); return null; } },
  { method: 'post', path: '/mfa/setup', authenticated: true, limit: slow, summary: 'Start two-step verification setup', body: z.object({ password: currentPassword }), handler: (req) => service.beginMfa(req, req.input.body) },
  { method: 'post', path: '/mfa/enable', authenticated: true, limit: slow, summary: 'Confirm two-step verification', body: z.object({ code: z.string().regex(/^\d{6}$/, 'Enter the 6-digit code.') }), handler: (req) => service.enableMfa(req, req.input.body) },
  { method: 'post', path: '/mfa/disable', authenticated: true, limit: slow, summary: 'Turn off two-step verification', body: z.object({ password: currentPassword }), handler: async (req) => { await service.disableMfa(req, req.input.body); return null; } },
]);
