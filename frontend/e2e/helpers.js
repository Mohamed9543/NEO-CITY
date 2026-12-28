import { expect, test as base } from '@playwright/test';
import { existsSync, readdirSync, readFileSync } from 'node:fs';

const file = new URL('../../.env', import.meta.url);
if (existsSync(file)) process.loadEnvFile(file); // only for SEED_PASSWORD; variables that are already set win

// Every test fails on an uncaught error or an unexpected console error.
export const test = base.extend({
  page: async ({ page }, use) => {
    const problems = [];
    page.on('pageerror', (e) => problems.push(e.message));
    page.on('console', (m) => m.type() === 'error' && !/status of 40[1349]/.test(m.text()) && problems.push(m.text()));
    await use(page);
    expect(problems).toEqual([]);
  },
});
export { expect };

export async function signIn(page, name) {
  const response = await page.request.post('/api/v1/auth/login', { data: { email: `${name}@neocity.test`, password: process.env.SEED_PASSWORD } });
  expect(response.ok(), 'sign-in').toBe(true);
}
export async function send(page, method, path, data) {
  const token = (await page.context().cookies()).find((c) => c.name === 'nc_csrf')?.value;
  return page.request[method](`/api/v1${path}`, { data, headers: { 'x-csrf-token': decodeURIComponent(token ?? '') } });
}
// Development and test email lands in backend/.outbox/.
export async function linkFor(email, page, kind = 'verify-email') {
  const folder = new URL('../../backend/.outbox/', import.meta.url);
  let link;
  await expect.poll(() => {
    const mail = readdirSync(folder).sort().reverse().map((n) => readFileSync(new URL(n, folder), 'utf8')).find((t) => t.includes(`To: ${email}`) && t.includes(`/${kind}`));
    link = mail?.match(/https?:\/\/\S+/)?.[0];
    return link;
  }).toBeTruthy();
  return page.goto(link);
}
export const pick = async (page, name, option) => {
  const field = page.getByLabel(name, { exact: true });
  if ((await field.evaluate((e) => e.tagName)) === 'SELECT') return field.selectOption({ label: option });
  await field.click();
  return page.getByRole('option', { name: option, exact: true }).click();
};
