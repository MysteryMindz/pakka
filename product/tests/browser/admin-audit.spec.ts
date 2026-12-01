import { expect, test } from './fixtures';
import { pageAs } from './auth';
import { registerByApi } from './registration-helpers';

test('admin manages a staff account and disabling it revokes its existing session', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto('/admin');
  const form = admin.getByRole('form', { name: 'Add a staff account' });
  const username = `audit-helper-${Date.now()}`;
  const name = `Audit helper ${Date.now()}`;
  await form.getByRole('textbox', { name: 'Full name', exact: true }).fill(name);
  await form.getByRole('textbox', { name: 'Username', exact: true }).fill(username);
  await form.getByRole('combobox', { name: 'Role', exact: true }).selectOption('nurse');
  await form.getByLabel('Temporary password').fill('AccountReview2026!');
  await form.getByRole('button', { name: 'Add account' }).click();
  const row = admin.getByRole('row').filter({ hasText: username });
  await expect(row).toContainText('Active');
  await row.getByLabel(`Role for ${name}`).selectOption('doctor');
  await expect(admin.getByRole('status')).toContainText('is now doctor');
  await row.getByRole('button', { name: 'Reset password' }).click();
  await row.getByLabel(`New temporary password for ${name}`).fill('ReplacementReview2026!');
  await row.getByRole('button', { name: 'Set', exact: true }).click();
  await expect(admin.getByRole('status')).toContainText('Temporary password set');
  const helper = await browser.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL! } });
  const login = await helper.request.post('/api/auth/login', { data: { username, password: 'ReplacementReview2026!' } });
  expect(login.ok()).toBe(true);
  expect((await login.json()).user.role).toBe('doctor');
  await row.getByRole('button', { name: 'Disable', exact: true }).click();
  await expect(row).toContainText('Disabled');
  expect((await helper.request.get('/api/auth/me')).status()).toBe(401);
  await row.getByRole('button', { name: 'Enable', exact: true }).click();
  await expect(row).toContainText('Active');
  await helper.close();
});

test('admin can call the next token and the public board shows that exact token without a patient name', async ({ browser, baseURL }) => {
  await registerByApi(browser, baseURL!);
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto('/nurse');
  const queue = admin.getByRole('region', { name: 'Registration queue' });
  await queue.getByLabel('Department', { exact: true }).selectOption('GM');
  await expect(queue.getByRole('button', { name: 'Call next token' })).toBeEnabled();
  const response = admin.waitForResponse(response => response.url().endsWith('/api/queue/call-next') && response.request().method() === 'POST');
  await queue.getByRole('button', { name: 'Call next token' }).click();
  const called = await response;
  expect(called.status()).toBe(200);
  const { token } = await called.json();
  await expect(queue.getByRole('status')).toContainText(`Called ${token}`);
  await admin.goto('/board');
  await expect(admin.getByText(`Last called: ${token}`)).toBeVisible();
  await expect(admin.getByText('Lakshmi Devi')).toHaveCount(0);
});

test('admin clinical views explain their read-only role and offer no clinician write controls', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto('/doctor/SYN-IPD-001');
  await expect(admin.getByRole('region', { name: 'Care plan dictation' })).toContainText('read-only');
  await expect(admin.getByRole('button', { name: 'Structure notes', exact: true })).toHaveCount(0);
  await expect(admin.getByRole('button', { name: 'Publish for patient playback' })).toHaveCount(0);
  await expect(admin.getByLabel("Doctor's exact words")).toBeDisabled();
});

test('admin can recover a failed content load without an indefinite loading screen', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  let failOnce = true;
  await admin.route('**/api/admin/content/hospital', async route => {
    if (failOnce) {
      failOnce = false;
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Hospital content temporarily unavailable.' }) });
    } else await route.continue();
  });
  await admin.goto('/admin');
  await admin.getByRole('tab', { name: 'Hospital content', exact: true }).click();
  await expect(admin.locator('main').getByRole('alert')).toContainText('temporarily unavailable');
  await admin.getByRole('button', { name: 'Retry content', exact: true }).click();
  await expect(admin.getByRole('region', { name: 'Hospital details' })).toContainText('Live: version');
});

test('admin audit date filters include the full selected local day', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, timezoneId: 'Asia/Kolkata' });
  const admin = await pageAs(browser, 'admin', baseURL!);
  const session = await admin.context().storageState();
  await context.addCookies(session.cookies);
  const page = await context.newPage();
  // Wait for an actual audited record read, rather than leaving the case before its client fetch finishes.
  expect((await admin.request.get('/api/visits/SYN-IPD-001')).ok()).toBe(true);
  await page.goto('/admin');
  await page.getByRole('tab', { name: 'Access audit' }).click();
  const audit = page.getByRole('region', { name: 'Access audit' });
  const day = await page.evaluate(() => {
    const now = new Date();
    return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
  });
  await audit.getByLabel('From', { exact: true }).fill(day);
  await audit.getByLabel('To', { exact: true }).fill(day);
  await audit.getByLabel('Visit', { exact: true }).fill('SYN-IPD-001');
  await audit.getByRole('button', { name: 'Search', exact: true }).click();
  await expect(audit.locator('tbody tr').first()).toContainText('SYN-IPD-001');
  await context.close();
});

test('admin assistant removes the previous action when a new request fails', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto('/admin');
  await admin.getByRole('button', { name: 'Pakka assistant', exact: true }).click();
  const assistant = admin.getByTestId('assistant');
  await assistant.getByLabel('Your request').fill('Send the missing stent label for IPD-001 to Test desk');
  await assistant.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(assistant.getByRole('button', { name: 'Send task', exact: true })).toBeVisible();
  await admin.route('**/api/assistant', route => route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporarily unavailable. Try again.' }) }));
  await assistant.getByLabel('Your request').fill('Open the entrance QR poster');
  await assistant.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(assistant.getByRole('alert')).toContainText('Temporarily unavailable');
  await expect(assistant.getByRole('button', { name: 'Send task', exact: true })).toHaveCount(0);
  await expect(assistant.getByLabel('Your request')).toHaveValue('Open the entrance QR poster');
});
