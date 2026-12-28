import { z } from 'zod';
import { can } from '../../config/permissions.js';
import { findByRef, paginate, present, searchPattern } from '../../repositories/base.js';
import { badRequest, conflict } from '../../utils/errors.js';
import { defineRoutes } from '../../utils/routes.js';
import { districtCode, id, pageQuery, refParams, search } from '../../utils/schemas.js';
import { audit } from '../administration/audit.model.js';
import { ALERT_CATEGORIES, User } from '../users/user.model.js';
import { Alert, Notification, SEVERITIES } from './alert.model.js';
import { alertEvents } from './alerts.service.js';

const note = z.object({ note: z.string().trim().max(500).optional() });

async function withAssignees(alerts) {
  const users = await User.find({ _id: { $in: alerts.map((a) => a.assignee).filter(Boolean) } }).select('name').lean();
  const names = Object.fromEntries(users.map((u) => [String(u._id), u.name]));
  return alerts.map((a) => ({ ...a, assignee: a.assignee ? { id: a.assignee, name: names[a.assignee] ?? 'Former user' } : null }));
}

async function change(req, action, apply) {
  const alert = await findByRef(Alert, req.input.params.id, 'Alert');
  if (alert.status === 'resolved') throw conflict('This alert is already resolved.');
  await apply(alert);
  alert.history.push({ action, by: req.user.name, note: req.input.body.note });
  await alert.save();
  await audit(req, `alert.${action}`, alert.code, req.input.body);
  const [result] = await withAssignees([present(alert)]);
  alertEvents.emit('alert', result);
  return result;
}

export const alerts = defineRoutes('/alerts', 'Alerts', [
  {
    method: 'get', path: '/', permission: 'alerts:read', summary: 'Search alerts',
    query: z.object({ ...pageQuery, q: search, category: z.enum(ALERT_CATEGORIES).optional(), severity: z.enum(SEVERITIES).optional(), status: z.enum(['open', 'acknowledged', 'resolved', 'active']).optional(), district: districtCode.optional(), mine: z.enum(['true']).optional() }),
    handler: async (req) => {
      const { page, limit, q, category, severity, status, district, mine } = req.input.query;
      const filter = {};
      if (q) filter.$or = [{ title: searchPattern(q) }, { code: searchPattern(q) }];
      if (category) filter.category = category;
      if (severity) filter.severity = severity;
      if (status) filter.status = status === 'active' ? { $ne: 'resolved' } : status;
      if (district) filter.district = district;
      if (mine) filter.assignee = req.user._id;
      const result = await paginate(Alert, filter, { page, limit, sort: { rank: -1, createdAt: -1 } });
      result.data = await withAssignees(result.data);
      return result;
    },
  },
  {
    method: 'get', path: '/summary', permission: 'alerts:read', summary: 'Unresolved alerts by severity',
    handler: async () => {
      const rows = await Alert.aggregate([{ $match: { status: { $ne: 'resolved' } } }, { $group: { _id: '$severity', count: { $sum: 1 } } }]);
      return Object.fromEntries(SEVERITIES.map((s) => [s, rows.find((r) => r._id === s)?.count ?? 0]));
    },
  },
  { method: 'get', path: '/assignees', permission: 'alerts:manage', summary: 'People who can own an alert', handler: async () => (await User.find({ status: 'active', isDemo: false }).select('name role').sort('name').limit(200).lean()).filter((u) => can(u.role, 'alerts:manage')).map((u) => ({ id: String(u._id), name: u.name })) },
  { method: 'get', path: '/:id', permission: 'alerts:read', summary: 'Alert detail and history', params: refParams, handler: async (req) => (await withAssignees([present(await findByRef(Alert, req.input.params.id, 'Alert'))]))[0] },
  { method: 'patch', path: '/:id/acknowledge', permission: 'alerts:manage', summary: 'Acknowledge an alert', params: refParams, body: note, handler: (req) => change(req, 'acknowledged', (a) => { a.status = 'acknowledged'; a.assignee ??= req.user._id; }) },
  {
    method: 'patch', path: '/:id/assign', permission: 'alerts:manage', summary: 'Assign an alert', params: refParams, body: note.extend({ assignee: id.nullable() }),
    handler: (req) => change(req, 'assigned', async (a) => {
      const { assignee } = req.input.body;
      if (assignee) {
        const user = await User.findOne({ _id: assignee, status: 'active' }).lean();
        if (!user || !can(user.role, 'alerts:manage')) throw badRequest('That person cannot manage alerts.');
      }
      a.assignee = assignee;
    }),
  },
  { method: 'patch', path: '/:id/resolve', permission: 'alerts:manage', summary: 'Resolve an alert', params: refParams, body: note, handler: (req) => change(req, 'resolved', (a) => { a.status = 'resolved'; a.resolvedAt = new Date(); a.suppressed = true; }) },
]);

export const notifications = defineRoutes('/notifications', 'Notifications', [
  {
    method: 'get', path: '/', authenticated: true, summary: 'Your notifications', query: z.object(pageQuery),
    handler: async (req) => {
      const page = await paginate(Notification, { user: req.user._id }, { ...req.input.query, sort: { createdAt: -1 } });
      page.data = page.data.map(({ user: _user, ...n }) => n);
      page.meta.unread = await Notification.countDocuments({ user: req.user._id, readAt: null });
      return page;
    },
  },
  { method: 'post', path: '/read', authenticated: true, summary: 'Mark all your notifications as read', handler: async (req) => { await Notification.updateMany({ user: req.user._id, readAt: null }, { readAt: new Date() }); return null; } },
]);
