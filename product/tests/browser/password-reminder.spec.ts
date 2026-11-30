import { expect, test, type Browser } from '@playwright/test';
import { pageAs } from './auth';

const TEMPORARY = 'temporary-start-2026';

async function signIn(browser: Browser, baseURL: string, username: string, password: string) {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Your ID').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  return page;
}

test('a temporary password never blocks sign-in; a corner reminder offers the change instead', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  const username = `nurse.temp${Date.now() % 1_000_000}`;
  const created = await admin.request.post('/api/admin/users', { data: { username, name: 'Temp Nurse', role: 'nurse', initialPassword: TEMPORARY } });
  expect(created.status()).toBe(201);

  // Straight to their own screen, not the change-password page.
  const nurse = await signIn(browser, baseURL!, username, TEMPORARY);
  await expect(nurse).toHaveURL(/\/nurse$/);
  const reminder = nurse.getByRole('complementary', { name: 'Password reminder' });
  await expect(reminder).toContainText('You are using a temporary password.');

  // "Not now" hides it for this browser session.
  await reminder.getByRole('button', { name: 'Not now' }).click();
  await expect(reminder).toHaveCount(0);
  await nurse.reload();
  await expect(nurse.getByRole('heading').first()).toBeVisible();
  await expect(nurse.getByRole('complementary', { name: 'Password reminder' })).toHaveCount(0);

  // A new session shows it again; changing the password removes it for good.
  const again = await signIn(browser, baseURL!, username, TEMPORARY);
  await expect(again).toHaveURL(/\/nurse$/);
  await again.getByRole('complementary', { name: 'Password reminder' }).getByRole('link', { name: 'Change password' }).click();
  await expect(again).toHaveURL(/\/account\/password/);
  await expect(again.getByRole('complementary', { name: 'Password reminder' })).toHaveCount(0);
  await again.getByLabel('Current password').fill(TEMPORARY);
  await again.getByLabel(/New password \(at least/).fill('my-own-pass-2026');
  await again.getByLabel('New password again').fill('my-own-pass-2026');
  await again.getByRole('button', { name: 'Change password' }).click();
  await expect(again).toHaveURL(/\/nurse$/);
  await expect(again.getByRole('heading').first()).toBeVisible();
  await expect(again.getByRole('complementary', { name: 'Password reminder' })).toHaveCount(0);
});
