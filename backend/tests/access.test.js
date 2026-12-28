import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { can, PERMISSIONS, ROLES } from '../src/config/permissions.js';
import { registry } from '../src/utils/routes.js';
import { Client, signIn, start, stop } from './helpers.js';

const clients = {};
beforeAll(async () => {
  await start();
  for (const role of ROLES) clients[role] = await signIn(role);
});
afterAll(stop);

// Walks every registered route, so a new endpoint is covered the moment it exists.
const ID = '0'.repeat(24);
const url = (route) => `${route.base}${route.path === '/' ? '' : route.path.replace(':id', ID)}`;
const guarded = registry.filter((r) => !r.public && !['/auth', '/users'].includes(r.base));

describe('role-based access', () => {
  it('names a real permission on every route', () => {
    for (const route of registry) if (route.permission) expect(Object.keys(PERMISSIONS)).toContain(route.permission);
  });
  it('refuses anonymous callers everywhere', async () => {
    for (const route of guarded) expect((await new Client().send(route.method, url(route), {})).status, `${route.method} ${url(route)}`).toBe(401);
  });
  it.each(ROLES)('gives %s exactly the permissions of the matrix', async (role) => {
    for (const route of guarded.filter((r) => r.permission && !can(role, r.permission))) {
      expect((await clients[role].send(route.method, url(route), {})).status, `${route.method} ${url(route)}`).toBe(403);
    }
    // Allowed calls use an id that does not exist or an empty body, so nothing changes: only 401/403 would be wrong.
    for (const route of guarded.filter((r) => r.permission && can(role, r.permission) && r.method === 'get')) {
      expect([401, 403, 500], `${route.method} ${url(route)}`).not.toContain((await clients[role].get(url(route))).status);
    }
  });
});

describe('administration', () => {
  const add = (role, email) => clients.SUPER_ADMIN.post('/admin/users', { email, name: 'Test Person', password: 'correct horse battery 9', role });
  it('stops a city admin from creating or changing administrators', async () => {
    const admin = clients.CITY_ADMIN;
    expect((await admin.post('/admin/users', { email: 'x1@neocity.test', name: 'Test Person', password: 'correct horse battery 9', role: 'CITY_ADMIN' })).status).toBe(403);
    expect((await admin.patch(`/admin/users/${clients.SUPER_ADMIN.user.id}`, { status: 'suspended' })).status).toBe(403);
    const { id } = (await add('VIEWER', 'x2@neocity.test')).body.data;
    expect((await admin.patch(`/admin/users/${id}`, { role: 'SUPER_ADMIN' })).status).toBe(403);
    expect((await admin.patch(`/admin/users/${id}`, { role: 'OPERATOR' })).body.data.role).toBe('OPERATOR');
  });
  it('stops people from changing their own role', async () => {
    expect((await clients.SUPER_ADMIN.patch(`/admin/users/${clients.SUPER_ADMIN.user.id}`, { role: 'VIEWER' })).status).toBe(400);
    const { body } = await clients.OPERATOR.patch('/users/me', { name: 'Op Erator', role: 'SUPER_ADMIN' });
    expect(body.data.role).toBe('OPERATOR');
  });
  it('ends sessions at once on suspension and records it without secrets', async () => {
    const { id } = (await add('OPERATOR', 'x3@neocity.test')).body.data;
    const person = new Client();
    await person.post('/auth/login', { email: 'x3@neocity.test', password: 'correct horse battery 9' });
    expect((await person.get('/auth/me')).status).toBe(200);
    await clients.SUPER_ADMIN.patch(`/admin/users/${id}`, { status: 'suspended' });
    expect((await person.get('/auth/me')).status).toBe(401);
    const log = (await clients.SUPER_ADMIN.get('/admin/audit-logs?q=x3@neocity.test')).body.data;
    expect(log.map((e) => e.action)).toContain('user.updated');
    expect(JSON.stringify(log)).not.toContain('battery');
  });
  it('keeps the demo account a viewer', async () => {
    const demo = (await clients.SUPER_ADMIN.get('/admin/users?q=demo')).body.data[0];
    expect((await clients.SUPER_ADMIN.patch(`/admin/users/${demo.id}`, { role: 'OPERATOR' })).status).toBe(400);
  });
});
