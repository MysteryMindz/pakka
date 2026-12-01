import { expect, test } from './fixtures';
import { pageAs, signInAsPatient } from './auth';
import { registerByApi } from './registration-helpers';

test('a patient can register on their own phone, open their visit and see their token without a staff login', async ({ browser, baseURL }) => {
  const context = await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } });
  const patient = await context.newPage();
  await patient.goto('/h/demo-ggh/register?device=own');
  await patient.getByRole('button', { name: /^I agree/ }).click();
  for (const words of ['Ramesh Nayak', '45', 'male', '98410 23456', 'Ganjam Odisha', 'fever', '3 days']) {
    await patient.locator('#registration-words').fill(words);
    await patient.getByRole('button', { name: 'Send', exact: true }).click();
    await patient.waitForFunction(() => !document.querySelector('[aria-busy="true"]')
      && (!document.querySelector<HTMLTextAreaElement>('#registration-words') || document.querySelector<HTMLTextAreaElement>('#registration-words')?.value === ''));
  }
  await patient.getByRole('button', { name: 'Yes, correct' }).click();
  await expect(patient.locator('.token-number')).toBeVisible();
  await expect(patient.locator('.sign-in-slip')).toContainText(/P-\d{7}/);
  await patient.getByRole('button', { name: /Open my visit/ }).click();
  await expect(patient).toHaveURL(/\/patient\/SYN-OPD-/);
  const id = new URL(patient.url()).pathname.split('/').pop();
  await patient.goto(`/token/${id}`);
  await expect(patient.getByRole('region', { name: 'Live token status' })).toContainText('Waiting for staff');
  expect((await patient.request.get('/api/auth/me')).ok()).toBe(true);
});

test('a republished correction clears an earlier patient answer even if the stale intermediate version was never fetched', async ({ browser, baseURL }) => {
  const visit = await registerByApi(browser, baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.goto(`/doctor/${visit.id}`);
  await doctor.getByLabel('Dictated notes').fill('Paracetamol 500 mg one tablet three times a day after food for 5 days. Review after 5 days.');
  await doctor.getByRole('button', { name: 'Structure notes', exact: true }).click();
  await doctor.getByRole('button', { name: 'Tick all after checking' }).click();
  await doctor.getByRole('button', { name: 'Confirm 2 items', exact: true }).click();
  const saved = doctor.getByRole('region', { name: 'Saved care plan' });
  await doctor.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(saved).toContainText('Patient playback: current');
  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  const questions = patient.getByRole('region', { name: 'My care plan questions' });
  await questions.getByRole('textbox').fill('How many days for paracetamol?');
  await questions.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(questions.locator('.answer.answered')).toContainText('5 days');
  let release!: () => void;
  const paused = new Promise<void>(resolve => { release = resolve; });
  await patient.route(`**/api/visits/${visit.id}/care-plan?**`, async route => { await paused; await route.continue(); });
  await saved.locator('.care-item').filter({ hasText: 'Paracetamol' }).getByRole('button', { name: 'Correct', exact: true }).click();
  await doctor.getByLabel('Corrected words').fill('Paracetamol 500 mg one tablet twice a day after food for 3 days.');
  await doctor.getByRole('button', { name: 'Re-structure correction' }).click();
  await doctor.getByRole('button', { name: 'Tick all after checking' }).click();
  await doctor.getByRole('button', { name: 'Confirm 1 item', exact: true }).click();
  await expect(saved).toContainText('Patient playback: stale');
  await doctor.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(saved).toContainText('Patient playback: current');
  release();
  await expect(patient.getByRole('region', { name: 'Your care plan' })).toContainText('3 days');
  await expect(questions.locator('.answer.answered')).toHaveCount(0);
  await patient.unrouteAll({ behavior: 'wait' });

  // A failed freshness check hides the previous plan until a successful retry.
  let fail = true;
  await patient.route(`**/api/visits/${visit.id}/care-plan?**`, async route => {
    if (fail) await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Care plan temporarily unavailable.' }) });
    else await route.continue();
  });
  await patient.getByRole('radio', { name: /Hindi/ }).click();
  const plan = patient.getByRole('region', { name: 'Your care plan' });
  await expect(plan.getByRole('button', { name: 'Retry care plan' })).toBeVisible();
  await expect(plan).not.toContainText('Paracetamol');
  fail = false;
  await plan.getByRole('button', { name: 'Retry care plan' }).click();
  await expect(plan).toContainText('Paracetamol');
});

test('admin patient and claim views expose read-only controls rather than forbidden clinical or document writes', async ({ browser, baseURL }) => {
  const visit = await registerByApi(browser, baseURL!);
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto(`/patient/${visit.id}`);
  await expect(admin.getByRole('region', { name: 'My care plan questions' })).toContainText('Read-only');
  await expect(admin.locator('#bridge-patient')).toHaveCount(0);
  await expect(admin.locator('#care-question')).toHaveCount(0);
  await admin.goto('/desk/SYN-IPD-001');
  await expect(admin.getByRole('region', { name: 'Claim readiness checklist' })).toContainText('Document review is read-only');
  await expect(admin.locator('input[type=file]')).toHaveCount(0);
});
