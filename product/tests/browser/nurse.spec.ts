import { expect, test, type Browser } from '@playwright/test';
import { pageAs } from './auth';
import { registerByApi } from './registration-helpers';

// Vitals by voice (vitals contract), the urgent vitals alert and pre-visit summary (summary contract),
// assisted intake (intake contract) and live updates (live contract).

async function recordVitals(browser: Browser, baseURL: string, visitId: string, words: string) {
  const nurse = await pageAs(browser, 'nurse', baseURL);
  await nurse.goto(`/nurse/visit/${visitId}`);
  const vitals = nurse.getByRole('region', { name: 'Vitals' });
  await vitals.getByLabel('Readings, in your words').fill(words);
  await vitals.getByRole('button', { name: 'Check readings' }).click();
  return { nurse, vitals };
}

test('a nurse checks and saves vitals by their words; a hedged reading is refused until reworded', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const visit = await registerByApi(browser, baseURL!);
  const { vitals } = await recordVitals(browser, baseURL!, visit.id, 'BP 130 by 80, pulse 88, temp about 99, SpO2 97');
  await expect(vitals.getByRole('alert').filter({ hasText: 'temp about 99' })).toBeVisible();
  await expect(vitals.getByRole('button', { name: /^Save \d+ readings?$/ })).toBeDisabled();

  await vitals.getByLabel('Readings, in your words').fill('BP 130 by 80, pulse 88, temperature 99.4, SpO2 97');
  await vitals.getByRole('button', { name: 'Check readings' }).click();
  const check = vitals.getByLabel('Readings to save');
  await expect(check).toContainText('130/80');
  await expect(check).toContainText('99.4');
  await vitals.getByRole('button', { name: 'Save 4 readings' }).click();
  await expect(vitals.getByRole('status')).toContainText('Saved.');
  const latest = vitals.getByLabel('Latest readings');
  await expect(latest).toContainText('130/80');
  await expect(latest).toContainText('97');
});

test('an urgent reading raises a vitals alert; the doctor sees it on the worklist and in the summary', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const visit = await registerByApi(browser, baseURL!);
  const { vitals } = await recordVitals(browser, baseURL!, visit.id, 'SpO2 85, pulse 92');
  await vitals.getByRole('button', { name: 'Save 2 readings' }).click();
  await expect(vitals.getByRole('status')).toContainText('urgent reading raised a nurse alert');

  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.goto('/nurse');
  await expect(nurse.locator('.alert-list li').filter({ hasText: 'Urgent vitals' }).first()).toBeVisible();

  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.goto('/doctor');
  const row = doctor.locator('table.worklist tr').filter({ has: doctor.locator(`a[href="/doctor/${visit.id}"]`) });
  await expect(row).toContainText('URGENT');
  await doctor.goto(`/doctor/${visit.id}`);
  const summary = doctor.getByRole('region', { name: 'Before you see the patient' });
  await expect(summary).toContainText(/no AI/i);
  await expect(summary.locator('.summary-line.urgent').first()).toBeVisible();
});

test('the desk registers for a patient whose son answers; the record and the summary say so', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const desk = await pageAs(browser, 'desk', baseURL!);
  await desk.goto('/h/demo-ggh/register');
  const who = desk.getByRole('region', { name: 'Who is answering' });
  await expect(who).toBeVisible({ timeout: 30_000 });
  await who.getByLabel('Someone on the patient’s behalf').check();
  await who.getByLabel('Their name').fill('Suresh Kumar');
  await who.getByLabel('Relation to the patient').selectOption('child');
  await desk.getByRole('button', { name: /^I agree/ }).click();
  for (const answer of ['Kamala Devi', '78', 'female', '98410 23456', 'Ganjam Odisha', 'fever', '3 days']) {
    await desk.locator('#registration-words').fill(answer);
    await desk.getByRole('button', { name: 'Send', exact: true }).click();
    await desk.waitForFunction(() => !document.querySelector('[aria-busy="true"]')
      && (document.querySelector<HTMLTextAreaElement>('#registration-words')?.value ?? '') === '');
  }
  await desk.getByRole('button', { name: 'Yes, correct' }).click();
  const slip = desk.locator('.sign-in-slip');
  await expect(slip).toContainText(/P-\d{7}/);
  await expect(slip).toContainText('Give these details to the patient');

  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.goto('/doctor');
  const row = doctor.locator('table.worklist tr').filter({ hasText: 'Kamala Devi' }).last();
  await expect(row).toContainText('Answers by Suresh Kumar');
  await row.getByRole('link').first().click();
  await expect(doctor.getByRole('region', { name: 'Before you see the patient' })).toContainText('Suresh Kumar');
});

test('the token board updates live when the nurse calls a token', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  await registerByApi(browser, baseURL!);
  await page.goto('/board');
  await expect(page.locator('.board-grid')).toBeVisible();
  const before = await page.locator('.board-grid').innerText();
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.goto('/nurse');
  await nurse.getByRole('button', { name: 'Call next token' }).click();
  await expect(nurse.getByRole('region', { name: 'Registration queue' }).getByRole('status')).toContainText('Called');
  // Live updates, not the 30-second safety refresh, must change the board.
  await expect.poll(async () => page.locator('.board-grid').innerText(), { timeout: 10_000 }).not.toBe(before);
});
