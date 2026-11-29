import { expect, test } from '@playwright/test';
import { pageAs, testPassword, testUsername } from './auth';

// One sign-in page for everyone; the app shows who is signed in and opens only that role's screens.

test('a wrong password is refused with a plain message', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Your ID').fill(testUsername('doctor'));
  await page.getByLabel('Password', { exact: true }).fill('not-the-password');
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page.locator('.turn-error')).toContainText('That ID and password do not match');
});

test('a doctor signs in, lands on their patient list, and sees who is signed in', async ({ page }) => {
  await page.goto('/login');
  await page.getByLabel('Your ID').fill(testUsername('doctor'));
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/doctor$/);
  const header = page.locator('header.staff-header');
  await expect(header.locator('.who-name')).toHaveText(/test doctor/i);
  await expect(header.locator('.role-tag')).toHaveText('Doctor');
  await expect(header.getByRole('link', { name: 'My patients' })).toBeVisible();
  await expect(header.getByRole('link', { name: 'Accounts and audit' })).toHaveCount(0);
});

test('signed-out people are sent to sign in, and come back after', async ({ page }) => {
  await page.goto('/nurse');
  await expect(page).toHaveURL(/\/login\?next=%2Fnurse/);
  await page.getByLabel('Your ID').fill(testUsername('nurse'));
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/nurse$/);
});

test('each role sees only its own screens', async ({ browser, baseURL }) => {
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.goto('/doctor/SYN-IPD-001');
  await expect(nurse.getByText("You don't have access to this page.")).toBeVisible();
  await nurse.goto('/admin');
  await expect(nurse.getByText("You don't have access to this page.")).toBeVisible();

  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.goto('/admin');
  await expect(doctor.getByText("You don't have access to this page.")).toBeVisible();
  await doctor.goto('/nurse');
  await expect(doctor.getByText("You don't have access to this page.")).toBeVisible();

  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto('/admin');
  await expect(admin.getByRole('region', { name: 'Staff accounts' })).toContainText(testUsername('doctor'));
});

// Signs in fresh (not the saved session other journeys reuse), because logging out ends that session.
test('logging out ends the session', async ({ page }) => {
  await page.goto('/login?next=%2Fnurse');
  await page.getByLabel('Your ID').fill(testUsername('desk'));
  await page.getByLabel('Password', { exact: true }).fill(testPassword);
  await page.getByRole('button', { name: 'Sign in' }).click();
  await expect(page).toHaveURL(/\/nurse$/);
  await page.getByRole('button', { name: 'Log out' }).click();
  await expect(page).toHaveURL(/\/login/);
  await page.goto('/nurse');
  await expect(page).toHaveURL(/\/login\?next=/);
});
