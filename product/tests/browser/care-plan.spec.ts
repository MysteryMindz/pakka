import { expect, test, type APIRequestContext, type Page } from '@playwright/test';
import { authFile } from './auth';

// Phase 2 care plan on the real API (docs/api-contract-phase2.md), on a freshly registered OPD visit.
// Signed in as the test doctor. The patient screen is opened by the same signed-in staff member for now;
// it moves to a patient sign-in once patient accounts are live.

test.use({ storageState: authFile('doctor') });

async function registerVisit(request: APIRequestContext): Promise<string> {
  const consentResponse = await request.get('/api/consent?lang=en');
  const consent = consentResponse.ok() ? await consentResponse.json() as { version: string; language: string } : null;
  let response = await request.post('/api/registration/turn', { data: { language: 'en', exactText: '', actionId: crypto.randomUUID(),
    ...(consent ? { consent: { version: consent.version, language: consent.language, accepted: true } } : {}) } });
  expect(response.ok()).toBe(true);
  let turn = await response.json() as { sessionId: string; readback: unknown };
  for (const exactText of ['My name is Lakshmi Devi', '52', 'female', '98410 23456', 'Ganjam Odisha', 'fever', '4 days']) {
    response = await request.post('/api/registration/turn', { data: { sessionId: turn.sessionId, language: 'en', exactText, actionId: crypto.randomUUID() } });
    expect(response.ok()).toBe(true);
    turn = await response.json();
  }
  expect(turn.readback).toBeTruthy();
  response = await request.post('/api/registration', { data: { sessionId: turn.sessionId, actionId: crypto.randomUUID(), syntheticAcknowledged: true } });
  expect(response.status()).toBe(201);
  return (await response.json() as { encounterId: string }).encounterId;
}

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

test('doctor dictates medicines and tests, ticks the dose guard, publishes; the patient sees only the confirmed plan', async ({ page, request }) => {
  test.setTimeout(90_000);
  const id = await registerVisit(request);

  await page.goto(`/patient/${id}`);
  await expect(page.getByText('Your doctor has not shared the care plan yet.')).toBeVisible();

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

  await page.goto(`/patient/${id}`);
  const plan = page.getByRole('region', { name: 'Your care plan' });
  await expect(plan.locator('strong.verbatim', { hasText: 'Paracetamol' }).first()).toBeVisible();
  await expect(plan).toContainText('Amoxicillin');
  await expect(plan).toContainText('CBC');
  await expect(plan).toContainText('102');

  // Hindi is a draft pack: the clinical plan stays in English with a normal notice.
  await page.getByRole('radio', { name: /Hindi/ }).click();
  await expect(plan.getByRole('note')).toBeVisible();
  await expect(plan).toContainText('Paracetamol');
});

test('a correction after publishing makes the patient playback stale until the doctor publishes again', async ({ page, request }) => {
  test.setTimeout(90_000);
  const id = await registerVisit(request);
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

  await page.goto(`/patient/${id}`);
  await expect(page.getByText('The doctor changed the plan. Please wait for the new version.')).toBeVisible();
  await expect(page.getByText('three times a day')).toHaveCount(0);
});

test('a sentence that is not understood blocks confirmation until it is dropped or reworded', async ({ page, request }) => {
  const id = await registerVisit(request);
  await page.goto(`/doctor/${id}`);
  await page.getByLabel('Dictated notes').fill('Continue the old syrup. CBC today.');
  await page.getByRole('button', { name: 'Structure notes' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Continue the old syrup' })).toBeVisible();
  const confirm = page.getByRole('button', { name: 'Confirm 1 item' });
  await expect(confirm).toBeDisabled();
  await page.getByRole('button', { name: 'Drop sentence' }).click();
  await expect(confirm).toBeEnabled();
});

test('a medicine with no duration can be saved but blocks publishing; withdrawing it clears the block', async ({ page, request }) => {
  test.setTimeout(90_000);
  const id = await registerVisit(request);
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
