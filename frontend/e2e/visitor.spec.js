import AxeBuilder from '@axe-core/playwright';
import { expect, linkFor, test } from './helpers.js';

test('a visitor explores the 3D city from the landing page', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 1 })).toContainText('UNDERSTAND.');
  await page.getByRole('button', { name: 'Traffic', exact: true }).click();
  await expect(page.getByAltText('Neo City, traffic view')).toBeVisible();
  await page.getByRole('button', { name: 'Explore Demo' }).first().click();
  await expect(page).toHaveURL(/\/app\/city/);
  const canvas = page.getByRole('img', { name: /3D view/ });
  await expect(canvas).toBeVisible();
  await expect(page.getByText('Building the city')).toBeHidden({ timeout: 30e3 });

  // Click into the scene until something under the pointer opens: buildings and roads both answer.
  const box = await canvas.boundingBox();
  const details = page.getByRole('complementary', { name: 'Details' });
  await expect(async () => {
    for (const [x, y] of [[0.6, 0.42], [0.56, 0.36], [0.5, 0.5]]) {
      await page.mouse.click(box.x + box.width * x, box.y + box.height * y);
      if (await details.isVisible()) break;
      await page.waitForTimeout(400);
    }
    await expect(details).toBeVisible({ timeout: 500 });
  }).toPass({ timeout: 30e3 });
  await expect(details.getByText('Now, modelled')).toBeVisible();

  await page.getByRole('switch', { name: 'Sensors' }).click();
  await expect(page.getByRole('switch', { name: 'Sensors' })).toBeChecked();
  await page.getByRole('radio', { name: 'Traffic heatmap' }).click();
  await expect(page.getByText('Stop and go')).toBeVisible();

  // The demo account can read, not change.
  await page.goto('/app/infrastructure');
  await expect(page.getByRole('button', { name: 'North Fire Station' })).toBeVisible();
  await expect(page.getByRole('button', { name: /^Add/ })).toHaveCount(0);
  await page.goto('/app/admin');
  await expect(page.getByRole('heading', { name: 'Administration' })).toHaveCount(0);
});

test('a new user registers, confirms the address and resets the password', async ({ page }) => {
  const email = `e2e-${Date.now()}@neocity.test`;
  await page.goto('/register');
  await page.getByLabel('Name').fill('E2E Person');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('correct horse battery');
  await page.getByRole('button', { name: /create/i }).click();
  await expect(page.getByText(/check your (email|inbox)/i)).toBeVisible();
  await linkFor(email, page);
  await page.getByRole('button', { name: 'Verify my email' }).click(); // a click, so that mail scanners do not use up the link
  await expect(page.getByRole('heading', { name: 'Your email is verified' })).toBeVisible();

  await page.goto('/forgot-password');
  await page.getByLabel('Email').fill(email);
  await page.getByRole('button', { name: /send/i }).click();
  await expect(page.getByRole('heading', { name: 'Check your inbox' })).toBeVisible();
  await linkFor(email, page, 'reset-password');
  await page.getByLabel('New password').fill('another good password');
  await page.getByRole('button', { name: /password/i }).click();
  await expect(page.getByRole('heading', { name: 'Your password is changed' })).toBeVisible();
  await page.goto('/login');
  await page.getByLabel('Email').fill(email);
  await page.getByLabel('Password').fill('another good password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.getByRole('heading', { name: 'Neo City now' })).toBeVisible();
  // Nothing about the session is readable by scripts.
  expect(await page.evaluate(() => [document.cookie, ...Object.values(localStorage), ...Object.values(sessionStorage)].join(' '))).not.toMatch(/nc_at|nc_rt|eyJ/);
});

test('without WebGL the city is an interactive plan', async ({ page }) => {
  await page.addInitScript(() => { const real = HTMLCanvasElement.prototype.getContext; HTMLCanvasElement.prototype.getContext = function getContext(kind, ...rest) { return /webgl/.test(kind) ? null : real.call(this, kind, ...rest); }; });
  await page.request.post('/api/v1/auth/demo');
  await page.goto('/app/city');
  await expect(page.getByText('3D is not available on this device')).toBeVisible();
  await expect(page.getByRole('radio', { name: 'Isometric' })).toHaveCount(0); // no camera to control
  const map = page.getByRole('group', { name: /arrow keys to move/ });
  await map.locator('polygon').filter({ hasText: 'Neo Spire' }).click();
  await expect(page.getByRole('complementary', { name: 'Details' }).getByRole('heading', { name: 'Neo Spire' })).toBeVisible();
});

for (const [path, name] of [['/', 'landing'], ['/login', 'sign-in'], ['/app', 'overview'], ['/app/city', '3D city'], ['/app/monitoring', 'monitoring'], ['/app/traffic', 'traffic'], ['/app/simulations', 'simulations'], ['/app/reports', 'reports'], ['/app/infrastructure', 'infrastructure'], ['/app/alerts', 'alerts'], ['/app/ai', 'assistant'], ['/app/settings', 'settings']]) {
  test(`accessibility: ${name}`, async ({ page }) => {
    if (path.startsWith('/app')) await page.request.post('/api/v1/auth/demo');
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto(path);
    await expect(page.locator('h1').first()).toBeVisible();
    await page.waitForTimeout(1200);
    const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa']).analyze();
    expect(violations.map((v) => `${v.id}: ${v.nodes.slice(0, 4).map((n) => n.html.slice(0, 160)).join(' | ')}`)).toEqual([]);
  });
}
