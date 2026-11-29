import { expect, test } from '@playwright/test';
import { pageAs, signInAsPatient, testPassword, testUsername } from './auth';
import { registerByApi } from './registration-helpers';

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
  await expect(header.locator('.who-name')).toContainText('Test');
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

test('a patient signs in with the ID and password from registration and sees only their own visit', async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const mine = await registerByApi(browser, baseURL!);
  const someoneElse = await registerByApi(browser, baseURL!);
  const patient = await signInAsPatient(browser, baseURL!, mine.username, mine.password);
  await expect(patient).toHaveURL(new RegExp(`/patient/${mine.id}$`));
  const header = patient.locator('header.staff-header');
  await expect(header.locator('.role-tag')).toHaveText('Patient');
  await expect(header.getByRole('link', { name: 'My visit' })).toBeVisible();
  await expect(header.getByRole('link', { name: 'My patients' })).toHaveCount(0);

  await patient.goto(`/patient/${someoneElse.id}`);
  await expect(patient.getByText(/You don.t have access to this page/)).toBeVisible();
  await patient.goto(`/doctor/${mine.id}`);
  await expect(patient.getByText(/You don.t have access to this page/)).toBeVisible();
  await patient.goto('/nurse');
  await expect(patient.getByText(/You don.t have access to this page/)).toBeVisible();
});

test('spaces in a patient password are ignored at sign-in', async ({ browser, baseURL }) => {
  const visit = await registerByApi(browser, baseURL!);
  const spaced = visit.password.replace(/\s/g, '').replace(/^(\d{4})/, '$1 ');
  await signInAsPatient(browser, baseURL!, visit.username, spaced);
});

test('an admin erases a visit after typing a reason and the id again; the patient can no longer sign in', async ({ browser, baseURL }) => {
  const visit = await registerByApi(browser, baseURL!);
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto('/admin');
  await admin.getByRole('tab', { name: 'Erase a visit' }).click();
  const erase = admin.getByRole('region', { name: 'Erase a visit' });
  await erase.getByLabel('Visit id', { exact: true }).fill(visit.id);
  await erase.getByLabel('Reason (kept in the audit)').fill('Patient erasure request approved by the records officer');
  const button = erase.getByRole('button', { name: 'Erase permanently' });
  await expect(button).toBeDisabled();
  await erase.getByLabel('Type the visit id again to confirm').fill(visit.id);
  await button.click();
  await expect(erase.getByRole('status')).toContainText(`Visit ${visit.id} was erased`);

  const patientLogin = await (await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })).newPage();
  await patientLogin.goto('/login');
  await patientLogin.getByLabel('Your ID').fill(visit.username);
  await patientLogin.getByLabel('Password', { exact: true }).fill(visit.password);
  await patientLogin.getByRole('button', { name: 'Sign in' }).click();
  await expect(patientLogin.locator('.turn-error')).toContainText('That ID and password do not match');
});
