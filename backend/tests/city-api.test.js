import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { evaluateAlerts } from '../src/modules/alerts/alerts.service.js';
import { Alert } from '../src/modules/alerts/alert.model.js';
import { csvCell } from '../src/modules/reports/reports.routes.js';
import { twin } from '../src/services/twin.js';
import { signIn, start, stop } from './helpers.js';

let admin, operator, analyst;
beforeAll(async () => {
  await start({ history: true });
  [admin, operator, analyst] = [await signIn('CITY_ADMIN'), await signIn('OPERATOR'), await signIn('URBAN_ANALYST')];
}, 60e3);
afterAll(stop);

describe('infrastructure', () => {
  it('searches, filters and pages', async () => {
    const first = (await operator.get('/buildings?district=DT&limit=5&sort=-height')).body;
    expect(first.data).toHaveLength(5);
    expect(first.data.every((b) => b.district === 'DT')).toBe(true);
    expect(first.meta.total).toBeGreaterThan(20);
    expect((await operator.get('/buildings?q=.*')).body.data).toEqual([]); // search text is never a pattern
    expect((await operator.get('/buildings?limit=1000')).status).toBe(422);
    const { x, z, code } = twin.city.buildings[0];
    const near = (await operator.get(`/buildings?near=${x},${z}&radius=30`)).body.data;
    expect(near.map((b) => b.code)).toContain(code);
  });
  it('writes changes through to the twin and the geometry', async () => {
    const { revision } = twin.city;
    expect((await operator.patch('/roads/RD-118', { status: 'closed' })).status).toBe(200);
    const { data } = (await operator.get('/cities/neo-city/geometry')).body;
    expect(data.roads.find((r) => r.code === 'RD-118').status).toBe('closed');
    expect(data.revision).toBeGreaterThan(revision);
    expect((await operator.get('/roads/RD-118')).body.data.live.volume).toBe(0);
  });
  it('adds a building only on a free plot', async () => {
    const taken = twin.city.buildings[0];
    const body = { name: 'Test Pavilion', type: 'civic', floors: 1, width: 8, depth: 8 };
    expect((await operator.post('/buildings', { ...body, x: taken.x, z: taken.z })).body.error.code).toBe('PLOT_TAKEN');
    expect((await operator.post('/buildings', { ...body, x: 9999, z: 0 })).status).toBe(400);
    const park = twin.city.blocks.find((b) => b.ground === 'park');
    const added = await operator.post('/buildings', { ...body, x: park.x + 12, z: park.z + 34 });
    expect(added.status, JSON.stringify(added.body)).toBe(201);
    expect(added.body.data).toMatchObject({ district: 'GR', status: 'operational' });
    // Operators may edit but not archive.
    expect((await operator.delete(`/buildings/${added.body.data.code}`)).status).toBe(403);
    expect((await admin.delete(`/buildings/${added.body.data.code}`)).status).toBe(200);
    expect(twin.city.buildings.some((b) => b.code === added.body.data.code)).toBe(false);
  });
  it('recalculates size-dependent values', async () => {
    const b = twin.city.buildings.find((x) => x.form === 'tower');
    const after = (await operator.patch(`/buildings/${b.code}`, { floors: b.floors + 5 })).body.data;
    expect(after.height).toBeGreaterThan(b.height);
    expect(after.capacity).toBeGreaterThan(0);
  });
});

describe('state at a moment', () => {
  it('returns modelled values for any hour nearby and refuses distant dates', async () => {
    const day = new Date().toISOString().slice(0, 10);
    const [night, noon] = await Promise.all([2, 12].map(async (h) => (await operator.get(`/cities/neo-city/state?at=${day}T${String(h).padStart(2, '0')}:00:00Z`)).body.data));
    expect(noon.traffic.activeVehicles).toBeGreaterThan(night.traffic.activeVehicles);
    expect(noon.buildings).toHaveLength(twin.city.buildings.length);
    expect((await operator.get('/cities/neo-city/state?at=2001-01-01')).status).toBe(400);
  });
});

describe('alerts', () => {
  it('raises once, notifies, assigns, resolves and does not nag', async () => {
    await evaluateAlerts();
    const total = await Alert.countDocuments();
    await evaluateAlerts();
    expect(await Alert.countDocuments()).toBe(total);
    const [alert] = (await operator.get('/alerts?q=closed&status=active')).body.data;
    expect(alert).toMatchObject({ category: 'traffic', status: 'open' });
    expect((await operator.get('/notifications')).body.meta.unread).toBeGreaterThan(0);
    expect((await operator.patch(`/alerts/${alert.id}/assign`, { assignee: analyst.user.id })).status).toBe(400); // analysts cannot manage alerts
    expect((await operator.patch(`/alerts/${alert.id}/acknowledge`, { note: 'On it' })).body.data.assignee.id).toBe(operator.user.id);
    expect((await operator.patch(`/alerts/${alert.id}/resolve`, {})).body.data.status).toBe('resolved');
    expect((await operator.patch(`/alerts/${alert.id}/resolve`, {})).status).toBe(409);
    await evaluateAlerts();
    expect((await operator.get('/alerts?q=closed&status=active')).body.data).toEqual([]);
    // Once the road has reopened, a new closure is news again.
    await operator.patch('/roads/RD-118', { status: 'open' });
    await evaluateAlerts();
    await operator.patch('/roads/RD-118', { status: 'closed' });
    await evaluateAlerts();
    expect((await operator.get('/alerts?q=closed&status=active')).body.data).toHaveLength(1);
  });
});

describe('analytics and reports', () => {
  it('serves history by period and district', async () => {
    const city = (await analyst.get('/analytics/energy')).body.data;
    const one = (await analyst.get('/analytics/energy?district=DT&compare=previous')).body.data;
    expect(city.points.length).toBeGreaterThan(100);
    expect(one.totals.demandKwh).toBeLessThan(city.totals.demandKwh);
    expect(one.previous.length).toBeGreaterThan(0);
    expect((await analyst.get('/analytics/energy?from=nonsense')).status).toBe(422);
  });
  it('exports a stored report as CSV and PDF', async () => {
    expect((await operator.post('/reports', { type: 'traffic' })).status).toBe(403);
    const report = (await analyst.post('/reports', { type: 'energy' })).body.data;
    const csv = await operator.get(`/reports/${report.id}/export.csv`);
    expect(csv.headers['content-disposition']).toContain(`${report.code}.csv`);
    expect(csv.text).toContain('Synthetic data');
    expect(csv.text.split('\r\n').length).toBeGreaterThan(report.rows.length);
    const pdf = await operator.get(`/reports/${report.id}/export.pdf`);
    expect(pdf.headers['content-type']).toBe('application/pdf');
    expect(pdf.body.subarray(0, 5).toString()).toBe('%PDF-');
  });
  it('neutralises spreadsheet formulas', () => expect(['=1+1', '@x', '+1', 'a,"b"', -5].map(csvCell)).toEqual(["'=1+1", "'@x", "'+1", '"a,""b"""', '-5']));
});

describe('NEO AI', () => {
  it('answers from data, keeps conversations private and respects roles', async () => {
    const asked = (await operator.post('/ai/chat', { message: 'Which district has the highest congestion?' })).body.data;
    expect(asked.messages[1].content).toMatch(/district|Downtown/i);
    expect(asked.messages[1].toolsUsed).toContain('get_current_state');
    expect((await analyst.get(`/ai/conversations/${asked.id}`)).status).toBe(404);
    expect((await analyst.post('/ai/chat', { message: 'and now?', conversation: asked.id })).status).toBe(404);
    const refused = (await operator.post('/ai/chat', { message: 'What happens if traffic increases by 20%?' })).body.data;
    expect(refused.messages[1].content).toContain('Urban Analyst'); // operators cannot run simulations, so neither can the assistant
    expect((await operator.delete(`/ai/conversations/${asked.id}`)).status).toBe(200);
  });

  it('summarises recent activity and platform status without internal details', async () => {
    const activity = await operator.get('/analytics/activity');
    expect(activity.status).toBe(200);
    expect(Array.isArray(activity.body.data)).toBe(true);
    const status = await operator.get('/analytics/status');
    expect(status.body.data).toMatchObject({ api: 'up', database: 'up' });
    expect(Object.keys(status.body.data)).toEqual(['api', 'database', 'simulation', 'ai']);
  });
});
