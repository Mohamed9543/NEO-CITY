import { readFileSync } from 'node:fs';
import { expect, pick, send, signIn, test } from './helpers.js'; // first: it loads .env, which the next import needs
import { totp } from '../../backend/src/modules/auth/crypto.js';

test('an analyst runs a traffic scenario, controls it, and exports a report', async ({ page }) => {
  await signIn(page, 'analyst');
  await page.goto('/app/simulations');
  const name = `E2E peak ${Date.now()}`;
  await page.getByLabel('Scenario name').fill(name);
  await page.getByRole('button', { name: 'Morning peak with 20% more traffic' }).click();
  if ((await page.getByLabel('Scenario name').inputValue()) !== name) await page.getByLabel('Scenario name').fill(name);
  await page.getByRole('button', { name: 'Run scenario' }).click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await page.getByRole('button', { name: 'Pause' }).first().click();
  await expect(page.getByText('Paused').first()).toBeVisible();
  await page.getByRole('button', { name: 'Resume' }).first().click();
  await expect(page.getByText('Completed').first()).toBeVisible({ timeout: 45e3 });
  await expect(page.getByRole('region', { name: 'Scenario compared with the baseline' }).getByText('Average speed')).toBeVisible();

  // The result is stored: a reload shows it again.
  await page.reload();
  await expect(page.getByRole('region', { name: 'Scenario compared with the baseline' })).toBeVisible();
  await page.getByRole('button', { name: 'Create report' }).click();
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('button', { name: 'CSV' })).toBeVisible();
  for (const [format, start] of [['CSV', /Average speed/], ['PDF', /^%PDF-/]]) {
    const [file] = await Promise.all([page.waitForEvent('download'), drawer.getByRole('button', { name: format }).click()]);
    expect(readFileSync(await file.path(), 'latin1')).toMatch(start);
  }
});

test('a city administrator closes a road and the traffic model reacts', async ({ page }) => {
  await signIn(page, 'cityadmin');
  await send(page, 'patch', '/roads/RD-020', { status: 'open' }); // a failed try may have left it closed
  const before = (await (await page.request.get('/api/v1/roads/RD-020')).json()).data;
  await page.goto('/app/infrastructure?type=road&edit=RD-020');
  const drawer = page.getByRole('dialog');
  await expect(drawer.getByRole('heading', { name: 'Edit', exact: true })).toBeVisible();
  await pick(page, 'Status', 'Closed').catch(() => pick(drawer, 'Status', 'Closed'));
  await drawer.getByRole('button', { name: 'Save changes' }).click();
  await expect(drawer.getByText('Closed').first()).toBeVisible();
  const after = (await (await page.request.get('/api/v1/roads/RD-020')).json()).data;
  expect(before.status).toBe('open');
  expect(after.status).toBe('closed');
  expect(after.live.volume).toBe(0);
  expect((await send(page, 'patch', '/roads/RD-020', { status: 'open' })).ok()).toBe(true);
});

test('NEO AI answers from the city model and keeps the conversation', async ({ page }) => {
  await signIn(page, 'analyst');
  await page.goto('/app/ai');
  await expect(page.getByText('It is not a language model')).toBeVisible();
  await page.getByRole('button', { name: 'Which district has the highest congestion?', exact: true }).click();
  await expect(page.getByText(/^Based on/)).toBeVisible({ timeout: 20e3 });
  await page.reload();
  await page.getByRole('button', { name: /Which district has the highest/ }).first().click();
  await expect(page.getByText(/^Based on/)).toBeVisible();
});

test('an administrator adds a user, changes the role and suspends the account', async ({ page, browser }) => {
  await signIn(page, 'admin');
  const email = `e2e-staff-${Date.now()}@neocity.test`;
  await page.goto('/app/admin');
  await page.getByRole('button', { name: 'Add a user' }).click();
  const dialog = page.getByRole('dialog');
  await dialog.getByLabel('Name').fill('E2E Staff');
  await dialog.getByLabel('Email').fill(email);
  await dialog.getByLabel('Initial password').fill('correct horse battery');
  await dialog.getByRole('button', { name: 'Add user' }).click();
  await page.getByLabel('Search users').fill(email);
  const row = page.getByRole('row').filter({ hasText: email });
  await expect(row).toBeVisible();

  const other = await (await browser.newContext()).newPage();
  const signedIn = await other.request.post('/api/v1/auth/login', { data: { email, password: 'correct horse battery' } });
  expect(signedIn.ok()).toBe(true);
  expect((await other.request.get('/api/v1/admin/users')).status()).toBe(403);
  await row.getByRole('button', { name: 'Suspend' }).click();
  await page.getByRole('dialog').getByRole('button', { name: 'Suspend' }).click();
  await expect(row.getByText('Suspended')).toBeVisible();
  expect((await other.request.get('/api/v1/auth/me')).status()).toBe(401);
  await page.getByRole('tab', { name: 'Audit log' }).click();
  await expect(page.getByText(email).first()).toBeVisible();
});

test('two-step sign-in is set up, asked for, and recovered from', async ({ page, browser }) => {
  const email = `e2e-mfa-${Date.now()}@neocity.test`;
  const password = 'correct horse battery';
  const admin = await (await browser.newContext()).newPage();
  await signIn(admin, 'admin');
  expect((await send(admin, 'post', '/admin/users', { name: 'E2E Two-step', email, password, role: 'VIEWER' })).ok()).toBe(true);

  const button = (name) => page.getByRole('button', { name, exact: true });
  const credentials = async () => {
    await page.goto('/login');
    await page.getByLabel('Email').fill(email);
    await page.getByLabel('Password', { exact: true }).fill(password);
    await button('Sign in').click();
  };
  await credentials();
  await page.waitForURL('**/app');
  await page.goto('/app/settings?tab=security');
  await button('Set up').click();
  await page.getByLabel('Confirm your password').fill(password);
  await button('Continue').click();
  const secret = await page.getByText('Enter this key').locator('span').innerText();
  const step = Math.floor(Date.now() / 30e3);
  await page.getByLabel('Verification code').fill(totp(secret, step));
  await button('Turn on').click();
  await expect(button('Copy codes')).toBeVisible();
  const codes = await page.getByRole('listitem').filter({ hasText: /^[a-z0-9]{6}-[a-z0-9]{6}$/ }).allInnerTexts();
  const [recovery] = codes;
  await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
  await button('Copy codes').click();
  await expect(page.getByText('Recovery codes copied')).toBeVisible();
  expect((await page.evaluate(() => navigator.clipboard.readText())).split(/\r?\n/)).toEqual(codes);
  await button('I have saved them').click();

  // The code of the next step: the one above is refused a second time.
  for (const code of [totp(secret, step + 1), recovery]) {
    await page.context().clearCookies();
    await credentials();
    await page.getByLabel('Verification code').fill('not-a-code');
    await button('Verify').click();
    await expect(page.getByRole('alert')).toContainText('That code is not valid');
    await page.getByLabel('Verification code').fill(code);
    await button('Verify').click();
    await page.waitForURL('**/app');
  }
});

test('a city administrator adds a building on a free plot at tablet width', async ({ page }) => {
  await page.setViewportSize({ width: 768, height: 1024 });
  await signIn(page, 'cityadmin');
  await page.goto('/app/infrastructure');
  await expect(page.getByRole('link', { name: 'Infrastructure' })).toHaveCSS('justify-content', 'center'); // the icon rail keeps its styles inside a tooltip
  await page.getByRole('button', { name: 'Add a building' }).click();
  const dialog = page.getByRole('dialog');
  const name = `E2E Tower ${Date.now()}`;
  await expect(dialog.getByLabel('Name')).toBeFocused();
  await dialog.getByLabel('Name').fill(name);
  const add = dialog.getByRole('button', { name: 'Add building' });
  await expect(add).toBeDisabled();
  await dialog.getByLabel('East (m)').fill('0');
  await dialog.getByLabel('South (m)').fill('24');
  await add.click();
  await expect(dialog.getByRole('alert')).toContainText('Choose a free plot');
  await dialog.getByLabel('East (m)').fill('152');
  await dialog.getByLabel('South (m)').fill('416');
  await add.click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  const code = new URL(page.url()).searchParams.get('edit');
  await page.getByRole('link', { name: 'Show in the 3D city' }).click();
  await expect(page.getByRole('complementary', { name: 'Details' }).getByText(name)).toBeVisible();
  expect((await send(page, 'delete', `/buildings/${code}`)).ok()).toBe(true); // frees the plot for the next run
});
