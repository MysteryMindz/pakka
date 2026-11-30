import { expect, test, type Page } from '@playwright/test';
import { pageAs } from './auth';
import { fakeSpeech, queueSpeech } from './fake-speech';

const VISIT = 'SYN-IPD-002';

/** Speaks one answer with a tap on the microphone (hands-free off in these tests). */
async function say(page: Page, text: string) {
  await queueSpeech(page, text);
  await page.getByRole('button', { name: /Answer by voice/ }).click();
}

test('a nurse helps a patient fill the admission form by voice; unsure answers are asked again; consent is witnessed', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset', { data: { id: VISIT } })).ok()).toBe(true);
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await fakeSpeech(nurse);
  await nurse.goto(`/forms/admission/${VISIT}`);
  await nurse.evaluate(() => { window.localStorage.setItem('pakka.language', 'en'); window.localStorage.setItem('pakka.handsFree', 'off'); });
  await nurse.reload();
  const form = nurse.getByTestId('voice-form');
  await expect(form.getByRole('heading', { name: 'Your admission form' })).toBeVisible({ timeout: 30_000 });
  await form.getByRole('button', { name: /Start speaking/ }).click();

  // About you: one sentence fills four fields, each with the words it came from.
  await expect(nurse.getByTestId('form-question')).toContainText('Tell us about yourself');
  await say(nurse, 'My name is Sunita Rao, I am 58 years old, female, and my number is 98400 11223.');
  await expect(nurse.getByTestId('form-field-name')).toContainText('Sunita Rao');
  await expect(nurse.getByTestId('form-field-mobile')).toContainText('98400 11223');
  await expect(nurse.getByTestId('form-field-sex')).toContainText('HEARD');
  await nurse.getByRole('button', { name: 'That is right, next' }).click();

  // Who to contact.
  await expect(nurse.getByTestId('form-question')).toContainText('Who should we contact');
  await say(nurse, 'My son Arjun. His number is 98410 23456.');
  await expect(nurse.getByTestId('form-field-kin_name')).toContainText('From: “son Arjun”');
  await expect(nurse.getByTestId('form-field-kin_relationship')).toContainText('Son');
  await nurse.getByRole('button', { name: 'That is right, next' }).click();

  // Health: the doubtful allergy is left empty and asked again directly.
  await say(nurse, 'I take metformin for sugar. I think I am allergic to penicillin or something like that.');
  await expect(nurse.getByTestId('form-field-medicines')).toContainText('Metformin');
  await expect(nurse.getByTestId('form-field-allergies')).toContainText('NOT SURE');
  await expect(nurse.getByTestId('form-field-allergies')).toContainText('Pakka does not guess');
  await expect(nurse.getByTestId('form-question')).toContainText('Are you allergic to penicillin?');
  await expect(nurse.getByRole('button', { name: 'That is right, next' })).toHaveCount(0);
  await say(nurse, 'Yes');
  await expect(nurse.getByTestId('form-field-allergies')).toContainText('Penicillin');
  await nurse.getByRole('button', { name: 'That is right, next' }).click();

  // Scheme: typed instead of spoken.
  await expect(nurse.getByTestId('form-question')).toContainText('Ayushman Bharat card');
  await nurse.getByRole('button', { name: 'Type instead' }).click();
  await nurse.getByLabel('Ayushman card').selectOption('no');
  await nurse.getByRole('button', { name: 'Use what I typed' }).click();
  await expect(nurse.getByTestId('form-field-ayushman_card')).toContainText('No');
  await nurse.getByRole('button', { name: 'That is right, next' }).click();

  // Read-back, then consent with the exact words and a staff witness.
  await expect(nurse.getByTestId('readback-contact')).toContainText('Arjun');
  await expect(nurse.getByTestId('readback-health')).toContainText('Penicillin');
  await nurse.getByRole('button', { name: 'Yes, all correct' }).click();
  await expect(nurse.getByTestId('consent-question')).toContainText('Do you agree to be admitted');
  await say(nurse, 'Yes, I agree.');
  await expect(nurse.getByTestId('consent-words')).toContainText('“Yes, I agree.”');
  await expect(nurse.getByTestId('consent-words')).toContainText('You said yes.');
  await nurse.getByLabel(/I was present and heard these words/).check();
  await nurse.getByRole('button', { name: 'Save my consent' }).click();
  await expect(nurse.getByTestId('form-done')).toBeVisible();

  // The desk sees the patient-reported answers and the witnessed consent; nothing turns green.
  const desk = await pageAs(browser, 'desk', baseURL!);
  await desk.goto(`/desk/${VISIT}`);
  const panel = desk.getByTestId('form-panel-admission');
  await expect(panel.getByTestId('form-status')).toHaveText('Complete', { timeout: 30_000 });
  await expect(panel).toContainText('patient-reported and not confirmed by a doctor');
  await expect(panel).toContainText('Penicillin');
  await expect(panel.getByTestId('form-consent')).toContainText('“Yes, I agree.”');
  await expect(panel.getByTestId('form-witness')).toBeVisible();
  await expect(panel).toContainText('signed consent form is still required');
  await expect(panel.locator('.status.confirmed, .status.ready, .status.seen')).toHaveCount(0);
});

test('a danger phrase while filling the form stops it and shows the emergency message', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset', { data: { id: 'SYN-IPD-003' } })).ok()).toBe(true);
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await fakeSpeech(nurse);
  await nurse.goto('/forms/admission/SYN-IPD-003');
  await nurse.evaluate(() => { window.localStorage.setItem('pakka.language', 'en'); window.localStorage.setItem('pakka.handsFree', 'off'); });
  await nurse.reload();
  await nurse.getByRole('button', { name: /Start speaking/ }).click({ timeout: 30_000 });
  await say(nurse, 'I have severe chest pain right now');
  await expect(nurse.getByTestId('voice-form').getByRole('alert')).toContainText('Please seek emergency staff now');
  await expect(nurse.getByTestId('form-field-name')).toContainText('Not answered yet');
});

test('hands-free: after "Start speaking", Pakka listens after every question without another tap on the microphone', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset', { data: { id: VISIT } })).ok()).toBe(true);
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await fakeSpeech(nurse);
  await nurse.goto(`/forms/admission/${VISIT}`);
  await nurse.evaluate(() => { window.localStorage.setItem('pakka.language', 'en'); window.localStorage.removeItem('pakka.handsFree'); });
  await nurse.reload();
  await queueSpeech(nurse, 'My name is Sunita Rao, I am 58 years old, female, and my number is 98400 11223.');
  await nurse.getByRole('button', { name: /Start speaking/ }).click({ timeout: 30_000 });
  await expect(nurse.getByTestId('form-field-mobile')).toContainText('98400 11223', { timeout: 30_000 });
  await nurse.getByRole('button', { name: 'That is right, next' }).click();
  await queueSpeech(nurse, 'My son Arjun. His number is 98410 23456.');
  await expect(nurse.getByTestId('form-field-kin_phone')).toContainText('98410 23456', { timeout: 30_000 });
  await nurse.getByRole('button', { name: 'That is right, next' }).click();
  // The doubtful allergy is asked again, and the answer is heard without a tap.
  await queueSpeech(nurse, 'I take metformin for sugar. I think I am allergic to penicillin or something like that.');
  await expect(nurse.getByTestId('form-question')).toContainText('Are you allergic to penicillin?', { timeout: 30_000 });
  await queueSpeech(nurse, 'Yes');
  await expect(nurse.getByTestId('form-field-allergies')).toContainText('Penicillin', { timeout: 30_000 });
  await expect(nurse.getByTestId('form-field-allergies')).toContainText('HEARD');
  // Saving is still the patient's decision: nothing moves on until "That is right, next".
  await expect(nurse.getByRole('button', { name: 'That is right, next' })).toBeVisible();
  expect(await nurse.evaluate(() => (window as unknown as { __listens: number }).__listens)).toBeGreaterThanOrEqual(4);
});
