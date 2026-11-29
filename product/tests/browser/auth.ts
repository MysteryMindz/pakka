import { expect, type Browser, type Page } from '@playwright/test';

export const staffTestRoles = ['doctor', 'nurse', 'desk', 'admin'] as const;
export type StaffTestRole = typeof staffTestRoles[number];

/** Test-only password for the local synthetic test accounts (never a real account). */
export const testPassword = process.env.PW_TEST_PASSWORD ?? 'journey-check-2026';
export const testUsername = (role: StaffTestRole) => `${role}.test`;
export const authFile = (role: StaffTestRole) => `tests/browser/.auth/${role}.json`;

/** A page signed in as a staff role, in its own browser context (so several roles can act in one journey). */
export async function pageAs(browser: Browser, role: StaffTestRole, baseURL: string): Promise<Page> {
  const context = await browser.newContext({ storageState: authFile(role), baseURL, extraHTTPHeaders: { Origin: baseURL } });
  return context.newPage();
}

/** Signs a patient in through the real sign-in page with the ID and password from their registration receipt. */
export async function signInAsPatient(browser: Browser, baseURL: string, username: string, password: string): Promise<Page> {
  // Start with no cookies: contexts otherwise inherit the test's storageState (for example a signed-in desk user).
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const page = await context.newPage();
  await page.goto('/login');
  await page.getByLabel('Your ID').fill(username);
  await page.getByLabel('Password', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Sign in' }).click();
  // The first patient page compiles in the dev server after sign-in.
  await expect(page).toHaveURL(/\/patient/, { timeout: 30_000 });
  return page;
}
