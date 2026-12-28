import mongoose from 'mongoose';
import request from 'supertest';
import { createApp } from '../src/app.js';
import { connectDatabase, disconnectDatabase } from '../src/config/database.js';
import { seedCity, seedUsers } from '../src/seed/seed.js';

export const app = createApp();
export const PASSWORD = process.env.SEED_PASSWORD;
export const ACCOUNTS = { SUPER_ADMIN: 'admin@neocity.test', CITY_ADMIN: 'cityadmin@neocity.test', URBAN_ANALYST: 'analyst@neocity.test', OPERATOR: 'operator@neocity.test' };

export async function start({ history = false } = {}) {
  await connectDatabase();
  await mongoose.connection.dropDatabase();
  await Promise.all(Object.values(mongoose.models).map((m) => m.init()));
  await seedCity({ reset: true, history });
  await seedUsers();
}
export const stop = disconnectDatabase;

const cookiesOf = (response) => Object.fromEntries((response.headers['set-cookie'] ?? []).map((c) => { const [pair] = c.split(';'); const i = pair.indexOf('='); return [pair.slice(0, i), pair.slice(i + 1)]; }));

// A signed-in caller: keeps cookies and sends the CSRF header like the web client does.
export class Client {
  jar = {};
  csrf = true;
  async send(method, path, body) {
    let call = request(app)[method](`/api/v1${path}`).set('Cookie', Object.entries(this.jar).map(([k, v]) => `${k}=${v}`).join('; '));
    if (this.csrf && this.jar.nc_csrf) call = call.set('X-CSRF-Token', decodeURIComponent(this.jar.nc_csrf));
    const response = await (body === undefined ? call : call.send(body));
    Object.assign(this.jar, cookiesOf(response));
    return response;
  }
  get = (path) => this.send('get', path);
  post = (path, body) => this.send('post', path, body);
  patch = (path, body) => this.send('patch', path, body);
  delete = (path) => this.send('delete', path);
}
export async function signIn(role) {
  const client = new Client();
  const response = role === 'VIEWER' ? await client.post('/auth/demo') : await client.post('/auth/login', { email: ACCOUNTS[role], password: PASSWORD });
  if (response.status !== 200) throw new Error(`sign-in as ${role} failed: ${JSON.stringify(response.body)}`);
  client.user = response.body.data.user;
  return client;
}
