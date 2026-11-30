import { expect, test, type Page } from '@playwright/test';
import { authFile, pageAs, signInAsPatient } from './auth';
import { registerByApi as registerVisit } from './registration-helpers';

// Phase 2 care plan on the real API (docs/api-contract-phase2.md), on a freshly registered OPD visit.
// The doctor uses the saved test-doctor session; the patient signs in with the ID and temporary password
// from their own registration receipt, as a real patient would.

test.use({ storageState: authFile('doctor') });

const notes = 'Tab Paracetamol 500 mg one tablet three times a day after food for 5 days. Amoxicillin 500 mg 1-0-1 for 1 week. CBC and urine routine today. Come back if fever is above 102.';

async function dictateAndConfirm(page: Page, words: string, count: number) {
  await page.getByLabel('Dictated notes').fill(words);
  await page.getByRole('button', { name: 'Structure notes' }).click();
  const proposed = page.getByRole('region', { name: 'Proposed items' });
  await expect(proposed).toBeVisible();
  const confirm = page.getByRole('button', { name: `Confirm ${count} item${count === 1 ? '' : 's'}` });
  await expect(confirm).toBeDisabled(); // dose guard not ticked yet
  await page.getByRole('button', { name: 'Tick all after checking' }).click();
  await expect(confirm).toBeEnabled();
  await confirm.click();
  await expect(page.getByRole('status').filter({ hasText: 'Confirmed and saved' })).toBeVisible({ timeout: 15_000 });
}

test('doctor dictates medicines and tests, ticks the dose guard, publishes; the patient sees only the confirmed plan', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const visit = await registerVisit(browser, baseURL!);
  const id = visit.id;

  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  await expect(patient).toHaveURL(new RegExp(`/patient/${id}`));
  await expect(patient.getByText('Your doctor has not shared the care plan yet.')).toBeVisible();

  await page.goto(`/doctor/${id}`);
  await page.getByLabel('Dictated notes').fill(notes);
  await page.getByRole('button', { name: 'Structure notes' }).click();
  const proposed = page.getByRole('region', { name: 'Proposed items' });
  await expect(proposed).toContainText('Paracetamol 500 mg');
  await expect(proposed).toContainText('Amoxicillin 500 mg');
  await expect(proposed).toContainText('urine routine');
  await expect(proposed.locator('mark.guard-mark').first()).toBeVisible();
  await expect(page.getByRole('region', { name: 'Saved care plan' })).toContainText('No care items are saved yet.');

  const confirm = page.getByRole('button', { name: /^Confirm \d+ items$/ });
  await expect(confirm).toBeDisabled();
  await page.getByRole('button', { name: 'Tick all after checking' }).click();
  await confirm.click();
  await expect(page.getByRole('status').filter({ hasText: 'Confirmed and saved' })).toBeVisible({ timeout: 15_000 });

  const saved = page.getByRole('region', { name: 'Saved care plan' });
  await expect(saved.getByText('Confirmed', { exact: true }).first()).toBeVisible();
  await expect(saved).toContainText('Patient playback: not created');
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(saved).toContainText('Patient playback: current');

  await patient.reload();
  const plan = patient.getByRole('region', { name: 'Your care plan' });
  await expect(plan.locator('strong.verbatim', { hasText: 'Paracetamol' }).first()).toBeVisible();
  await expect(plan).toContainText('Amoxicillin');
  await expect(plan).toContainText('CBC');
  await expect(plan).toContainText('102');

  // Hindi has no care-plan sentences yet: the clinical plan stays in English with a normal notice.
  await patient.getByRole('radio', { name: /Hindi/ }).click();
  await expect(plan.getByRole('note')).toBeVisible();
  await expect(plan).toContainText('Paracetamol');
});

test('a correction after publishing makes the patient playback stale until the doctor publishes again', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const visit = await registerVisit(browser, baseURL!);
  const id = visit.id;
  await page.goto(`/doctor/${id}`);
  await dictateAndConfirm(page, 'Tab Paracetamol 500 mg one tablet three times a day after food for 5 days.', 1);
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  const saved = page.getByRole('region', { name: 'Saved care plan' });
  await expect(saved).toContainText('Patient playback: current');

  await saved.getByRole('button', { name: 'Correct' }).click();
  await page.getByLabel('Corrected words').fill('Tab Paracetamol 500 mg one tablet twice a day after food for 5 days.');
  await page.getByRole('button', { name: 'Re-structure correction' }).click();
  await expect(page.getByRole('region', { name: 'Proposed items' })).toContainText('Correction');
  await page.getByRole('button', { name: 'Tick all after checking' }).click();
  await page.getByRole('button', { name: 'Confirm 1 item' }).click();
  await expect(saved).toContainText('Patient playback: stale', { timeout: 15_000 });

  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  await expect(patient.getByText('The doctor changed the plan. Please wait for the new version.')).toBeVisible();
  await expect(patient.getByText('three times a day')).toHaveCount(0);
});

test('a sentence that is not understood blocks confirmation until it is dropped or reworded', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { id } = await registerVisit(browser, baseURL!);
  await page.goto(`/doctor/${id}`);
  await page.getByLabel('Dictated notes').fill('Continue the old syrup. CBC today.');
  await page.getByRole('button', { name: 'Structure notes' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Continue the old syrup' })).toBeVisible();
  const confirm = page.getByRole('button', { name: 'Confirm 1 item' });
  await expect(confirm).toBeDisabled();
  await page.getByRole('button', { name: 'Drop sentence' }).click();
  await expect(confirm).toBeEnabled();
});

test('a medicine with no duration can be saved but blocks publishing; withdrawing it clears the block', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const { id } = await registerVisit(browser, baseURL!);
  await page.goto(`/doctor/${id}`);
  await page.getByLabel('Dictated notes').fill('Tab Paracetamol 500 mg one tablet three times a day after food.');
  await page.getByRole('button', { name: 'Structure notes' }).click();
  await expect(page.locator('.missing-line').first()).toContainText('duration');
  await page.getByRole('button', { name: 'Tick all after checking' }).click();
  await page.getByRole('button', { name: 'Confirm 1 item' }).click();
  const saved = page.getByRole('region', { name: 'Saved care plan' });
  await expect(saved.getByRole('note').filter({ hasText: 'Before publishing' })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole('button', { name: 'Publish for patient playback' })).toBeDisabled();

  await saved.getByRole('button', { name: 'Withdraw' }).click();
  await saved.getByRole('button', { name: 'Yes, withdraw' }).click();
  await expect(saved).toContainText('No care items are saved yet.');
});

test('the patient repeats the plan back; a wrong frequency reaches the doctor as a difference, and a plan change makes it stale', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const visit = await registerVisit(browser, baseURL!);
  await page.goto(`/doctor/${visit.id}`);
  await dictateAndConfirm(page, 'Tab Paracetamol 500 mg one tablet three times a day after food for 5 days.', 1);
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(page.getByRole('region', { name: 'Saved care plan' })).toContainText('Patient playback: current');

  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  await patient.locator('#repeat-words').fill('I take paracetamol 500 mg one tablet two times a day after food for 5 days');
  await patient.getByRole('button', { name: 'Check my words' }).click();
  await expect(patient.getByText('Your words were saved for your doctor to check with you.')).toBeVisible();

  const teach = page.getByRole('region', { name: 'Patient teach-back' });
  await expect(teach).toContainText('Difference for doctor review', { timeout: 15_000 });
  await expect(teach).toContainText(/Different: frequency/);
  await expect(teach).not.toContainText('understood');

  // Any plan change makes the earlier repeat-back out of date.
  const saved = page.getByRole('region', { name: 'Saved care plan' });
  await saved.getByRole('button', { name: 'Correct' }).click();
  await page.getByLabel('Corrected words').fill('Tab Paracetamol 500 mg one tablet twice a day after food for 5 days.');
  await page.getByRole('button', { name: 'Re-structure correction' }).click();
  await page.getByRole('button', { name: 'Tick all after checking' }).click();
  await page.getByRole('button', { name: 'Confirm 1 item' }).click();
  await expect(teach).toContainText('out of date', { timeout: 15_000 });
});

test('patient questions are answered only from the published plan; others are saved for the doctor', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const visit = await registerVisit(browser, baseURL!);
  await page.goto(`/doctor/${visit.id}`);
  await dictateAndConfirm(page, 'Tab Paracetamol 500 mg one tablet three times a day after food for 5 days. Review after 5 days.', 2);
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(page.getByRole('region', { name: 'Saved care plan' })).toContainText('Patient playback: current');

  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  const questions = patient.getByRole('region', { name: 'My care plan questions' });
  await questions.getByRole('textbox').fill('How many days for paracetamol?');
  await questions.getByRole('button', { name: 'Ask' }).click();
  await expect(questions).toContainText(/From your doctor.s words/);
  await expect(questions).toContainText('5 days');
  await expect(questions).toContainText(/Doctor.s exact words/);

  await questions.getByRole('textbox').fill('Can I drink alcohol with this?');
  await questions.getByRole('button', { name: 'Ask' }).click();
  await expect(questions).toContainText('Saved for your doctor');

  await page.reload();
  await expect(page.getByRole('region', { name: 'Patient questions for doctor' })).toContainText('Can I drink alcohol with this?', { timeout: 15_000 });
});

test('the conversation bridge: patient words reach the doctor; clinical doctor words never reach the patient', async ({ page, browser, baseURL }) => {
  test.setTimeout(120_000);
  const visit = await registerVisit(browser, baseURL!);
  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  await patient.getByRole('radio', { name: /Hindi/ }).click();
  const patientBridge = patient.locator('section.bridge'); // its title is in the patient's chosen language
  await patient.locator('#bridge-patient').fill('मुझे रात में ज़्यादा बुखार आता है');
  await patientBridge.getByRole('button', { name: 'भेजें' }).click();

  await page.goto(`/doctor/${visit.id}`);
  const doctorBridge = page.getByRole('region', { name: 'Talking with the patient' });
  await expect(doctorBridge).toContainText('मुझे रात में ज़्यादा बुखार आता है', { timeout: 15_000 });

  const nonClinicalWords = 'Please wait outside, the nurse will call you';
  await page.locator('#bridge-doctor').fill(nonClinicalWords);
  await doctorBridge.getByRole('button', { name: 'Send' }).click();
  const doctorTurn = doctorBridge.locator('li.bridge-turn').filter({ hasText: nonClinicalWords });
  const fallback = doctorTurn.getByText('the patient sees your own words');
  const approve = doctorTurn.getByRole('button', { name: 'Approve and show to patient' });
  await expect(fallback.or(approve)).toBeVisible();
  let patientWords = nonClinicalWords;
  if (await approve.isVisible()) {
    await expect(doctorTurn).toContainText('Proposed hi translation:');
    patientWords = (await doctorTurn.locator('.bridge-translation span[lang]').textContent())?.trim() ?? '';
    expect(patientWords).not.toBe('');
    await approve.click();
    await expect(doctorTurn).toContainText('Shown to patient');
  }
  await page.locator('#bridge-doctor').fill('Take two tablets of Paracetamol at night');
  await doctorBridge.getByRole('button', { name: 'Send' }).click();
  await expect(doctorBridge).toContainText('Add this to the care plan instead');

  await expect(patientBridge).toContainText(patientWords, { timeout: 15_000 });
  await expect(patientBridge).not.toContainText('Paracetamol');
});

test('after publishing, the patient gets today steps in order and moves through them by button and by voice words', async ({ page, browser, baseURL }) => {
  test.setTimeout(150_000);
  const visit = await registerVisit(browser, baseURL!);
  await page.goto(`/doctor/${visit.id}`);
  await dictateAndConfirm(page, 'CBC today. Tab Paracetamol 500 mg one tablet three times a day after food for 5 days. Review after 5 days.', 3);
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(page.getByRole('region', { name: 'Saved care plan' })).toContainText('Patient playback: current');

  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  const guide = patient.locator('section.guide');
  const steps = guide.locator('li.guide-step');
  await expect(steps).toHaveCount(3);
  await expect(steps.nth(0)).toContainText('CBC');
  await expect(steps.nth(0)).toHaveAttribute('aria-current', 'step');
  await expect(steps.nth(1)).not.toContainText('Paracetamol'); // the pharmacy step never lists medicines
  await expect(steps.nth(2)).toContainText('Review after 5 days');

  await steps.nth(0).getByRole('button', { name: /I.m done/ }).click();
  await expect(steps.nth(0)).toHaveClass(/done/);
  await expect(steps.nth(1)).toHaveAttribute('aria-current', 'step');

  await guide.locator('#guide-words').fill('where now');
  await guide.getByRole('button', { name: 'Send' }).click();
  await expect(guide.locator('.guide-reply')).toBeVisible();
  await guide.locator('#guide-words').fill('I am done');
  await guide.getByRole('button', { name: 'Send' }).click();
  await expect(steps.nth(1)).toHaveClass(/done/);

  // A danger phrase stops the guide and reaches a nurse, linked to this visit.
  await guide.locator('#guide-words').fill('I have chest pain');
  await guide.getByRole('button', { name: 'Send' }).click();
  await expect(guide.getByRole('alert')).toBeVisible();
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.goto('/nurse');
  const alert = nurse.locator('.alert-list li').filter({ hasText: 'I have chest pain' }).first();
  await expect(alert.getByRole('link', { name: /Open this patient.s visit/ })).toHaveAttribute('href', `/patient/${visit.id}`);

  // The token page shows where to go from the published content.
  await patient.goto(`/token/${visit.id}`);
  await expect(patient.getByRole('region', { name: 'Live token status' })).toBeVisible();
  await expect(patient.getByLabel('Where to go')).toBeVisible();
});
