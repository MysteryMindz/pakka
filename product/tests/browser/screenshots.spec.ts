import { expect, test, type Page } from '@playwright/test';
import { authFile, pageAs, signInAsPatient } from './auth';
import { openRegister, registerByApi } from './registration-helpers';

// Regenerates the README screenshots in docs/images/ (fictional data only). Skipped in normal runs:
//   PW_SCREENSHOTS=1 npx playwright test screenshots
test.skip(!process.env.PW_SCREENSHOTS, 'only when regenerating README screenshots (PW_SCREENSHOTS=1)');
test.use({ viewport: { width: 1280, height: 860 } });

const out = (name: string) => `../docs/images/${name}.png`;
async function shot(page: Page, name: string, full = false) {
  await page.waitForLoadState('load');
  await page.waitForTimeout(900);
  await page.screenshot({ path: out(name), fullPage: full });
}

test('README screenshots', async ({ browser, baseURL }) => {
  test.setTimeout(300_000);
  const kiosk = await (await browser.newContext({ baseURL, viewport: { width: 1280, height: 860 }, storageState: { cookies: [], origins: [] } })).newPage();

  await kiosk.goto('/');
  await shot(kiosk, 'home');

  // Registration in Hindi, part-way through, with the live form filling in.
  await openRegister(kiosk);
  await kiosk.getByRole('radio', { name: /Hindi/ }).click();
  for (const words of ['मेरा नाम कमला देवी है', '52', 'महिला']) {
    await kiosk.locator('#registration-words').fill(words);
    await kiosk.getByRole('button', { name: 'भेजें', exact: true }).click();
    await kiosk.waitForFunction(() => (document.querySelector<HTMLTextAreaElement>('#registration-words')?.value ?? '') === '');
  }
  await shot(kiosk, 'register-hindi');

  // The doctor dictates, checks the dose guard, confirms and publishes.
  const visit = await registerByApi(browser, baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.setViewportSize({ width: 1280, height: 860 });
  await doctor.goto(`/doctor/${visit.id}`);
  await doctor.getByLabel('Dictated notes').fill('Tab Paracetamol 500 mg one tablet three times a day after food for 5 days. Amoxicillin 500 mg 1-0-1 for 1 week. CBC today. Come back if fever is above 102. Review after 5 days.');
  await doctor.getByRole('button', { name: 'Structure notes' }).click();
  const proposed = doctor.getByRole('region', { name: 'Proposed items' });
  await expect(proposed).toBeVisible();
  await proposed.scrollIntoViewIfNeeded();
  await shot(doctor, 'doctor-dose-guard');
  await doctor.getByRole('button', { name: 'Tick all after checking' }).click();
  await doctor.getByRole('button', { name: /^Confirm \d+ items$/ }).click();
  await expect(doctor.getByRole('status').filter({ hasText: 'Confirmed and saved' })).toBeVisible({ timeout: 15_000 });
  await doctor.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(doctor.getByRole('region', { name: 'Saved care plan' })).toContainText('Patient playback: current');

  // The patient sees the confirmed plan and today's steps.
  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  await patient.setViewportSize({ width: 1280, height: 860 });
  await expect(patient.locator('.medicine-card').first()).toBeVisible();
  await shot(patient, 'patient-care-plan');
  await patient.locator('section.guide').scrollIntoViewIfNeeded();
  await shot(patient, 'patient-steps');

  // Patient on a phone.
  await patient.setViewportSize({ width: 390, height: 844 });
  await patient.goto(`/token/${visit.id}`);
  await shot(patient, 'phone-token');

  // Nurse vitals with an urgent reading.
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.setViewportSize({ width: 1280, height: 860 });
  await nurse.goto(`/nurse/visit/${visit.id}`);
  const vitals = nurse.getByRole('region', { name: 'Vitals' });
  await vitals.getByLabel('Readings, in your words').fill('BP 150 by 95, pulse 112, temperature 101.2, SpO2 89');
  await vitals.getByRole('button', { name: 'Check readings' }).click();
  await expect(vitals.getByLabel('Readings to save')).toBeVisible();
  await nurse.evaluate(() => document.querySelector('.vitals-check')?.scrollIntoView({ block: 'center' }));
  await shot(nurse, 'nurse-vitals');

  // The doctor's worklist and summary.
  await vitals.getByRole('button', { name: /^Save \d+ readings?$/ }).click();
  await doctor.goto(`/doctor/${visit.id}`);
  await expect(doctor.locator('.summary-line.urgent').first()).toBeVisible();
  await doctor.evaluate(() => document.querySelector('.visit-summary')?.scrollIntoView({ block: 'start' }));
  await shot(doctor, 'doctor-summary');

  // Admin: hospital content.
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.setViewportSize({ width: 1280, height: 860 });
  await admin.goto('/admin');
  await admin.getByRole('tab', { name: 'Hospital content' }).click();
  await admin.getByRole('tab', { name: /Rooms and directions/ }).click();
  await expect(admin.getByRole('region', { name: 'Rooms and directions' })).toBeVisible();
  await shot(admin, 'admin-content');

  // Phone simulator.
  await kiosk.goto('/phone');
  await shot(kiosk, 'phone-simulator');
});

test.describe('signed-in desk', () => {
  test.use({ storageState: authFile('desk') });
  test('README screenshot: registration receipt', async ({ page }) => {
    test.setTimeout(120_000);
    await openRegister(page);
    for (const answer of ['Lakshmi Devi', '52', 'female', '98410 23456', 'Ganjam Odisha', 'fever', '3 days']) {
      await page.locator('#registration-words').fill(answer);
      await page.getByRole('button', { name: 'Send', exact: true }).click();
      await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]') && (document.querySelector<HTMLTextAreaElement>('#registration-words')?.value ?? '') === '');
    }
    await page.getByRole('button', { name: 'Yes, correct' }).click();
    await expect(page.locator('.sign-in-slip')).toBeVisible();
    await shot(page, 'receipt');
  });
});

// ---- Screens added after the redesign (claims, tasks, voice forms, hands-free, QR poster) ----------------------

test('README screenshots: claim desk, doctor case, tasks and QR poster', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.request.post('/api/demo/reset', { data: { id: 'SYN-IPD-001' } });
  const desk = await pageAs(browser, 'desk', baseURL!);
  await desk.setViewportSize({ width: 1280, height: 860 });
  await desk.goto('/desk/SYN-IPD-001');
  await shot(desk, 'claim-desk');
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.setViewportSize({ width: 1280, height: 860 });
  await doctor.goto('/doctor/SYN-IPD-001');
  await shot(doctor, 'doctor-case');
  await doctor.goto('/tasks?visit=SYN-IPD-001');
  await shot(doctor, 'tasks');
  await admin.setViewportSize({ width: 1280, height: 860 });
  await admin.goto('/admin/poster');
  await shot(admin, 'qr-poster');
});

test('README screenshots: voice admission form on a phone, and the staff panel', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const { fakeSpeech, queueSpeech } = await import('./fake-speech');
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.request.post('/api/demo/reset', { data: { id: 'SYN-IPD-002' } });
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.setViewportSize({ width: 390, height: 844 });
  await fakeSpeech(nurse);
  await nurse.goto('/forms/admission/SYN-IPD-002');
  await nurse.evaluate(() => { window.localStorage.setItem('pakka.language', 'en'); window.localStorage.setItem('pakka.handsFree', 'off'); });
  await nurse.reload();
  await nurse.getByRole('button', { name: /Start speaking/ }).waitFor({ timeout: 30_000 });
  await shot(nurse, 'form-start', true);
  await nurse.getByRole('button', { name: /Start speaking/ }).click();
  const say = async (text: string) => { await queueSpeech(nurse, text); await nurse.getByRole('button', { name: /Answer by voice/ }).click(); };
  await say('My name is Sunita Rao, I am 58 years old, female, and my number is 98400 11223.');
  await nurse.getByTestId('form-field-name').getByText('Sunita Rao', { exact: true }).waitFor();
  await nurse.getByRole('button', { name: 'That is right, next' }).click();
  await say('My son Arjun. His number is 98410 23456.');
  await nurse.getByTestId('form-field-kin_phone').getByText('98410 23456', { exact: true }).waitFor();
  await shot(nurse, 'form-voice', true);
  await nurse.getByRole('button', { name: 'That is right, next' }).click();
  await say('I take metformin for sugar. I think I am allergic to penicillin or something like that.');
  await nurse.getByTestId('form-field-allergies').getByText('NOT SURE', { exact: true }).waitFor();
  await shot(nurse, 'form-unsure', true);
  await say('Yes');
  await nurse.getByRole('button', { name: 'That is right, next' }).click();
  await say('Yes, I have one');
  await nurse.getByRole('button', { name: 'That is right, next' }).click();
  await nurse.getByTestId('readback-health').waitFor();
  await nurse.getByRole('button', { name: 'Yes, all correct' }).click();
  await nurse.getByTestId('consent-question').waitFor();
  await nurse.evaluate(() => window.localStorage.setItem('pakka.language', 'hi'));
  await nurse.reload();
  await nurse.getByTestId('consent-question').waitFor();
  await queueSpeech(nurse, 'हाँ, मैं सहमत हूँ।');
  await nurse.getByRole('button', { name: /बोलकर जवाब दें/ }).click();
  await nurse.getByTestId('consent-words').waitFor();
  await shot(nurse, 'form-consent-hindi', true);
  await nurse.getByLabel(/मैं मौजूद/).check();
  await nurse.getByRole('button', { name: /सहमति सेव करें/ }).click();
  await nurse.getByTestId('form-done').waitFor();
  const desk = await pageAs(browser, 'desk', baseURL!);
  await desk.setViewportSize({ width: 1280, height: 860 });
  await desk.goto('/desk/SYN-IPD-002');
  const panel = desk.getByTestId('form-panel-admission');
  await panel.getByTestId('form-witness').waitFor({ timeout: 30_000 });
  await panel.screenshot({ path: out('form-staff-panel') });
});

test.describe('hands-free registration', () => {
  test.use({ storageState: authFile('desk') });
  test('README screenshot: words shown with a countdown before they are sent', async ({ page }) => {
    test.setTimeout(120_000);
    const { fakeSpeech, queueSpeech } = await import('./fake-speech');
    await fakeSpeech(page);
    await openRegister(page);
    await queueSpeech(page, 'My name is Lakshmi Devi');
    await page.getByRole('button', { name: 'Speak', exact: true }).click();
    await expect(page.getByTestId('auto-send')).toBeVisible();
    await shot(page, 'hands-free');
  });
});
