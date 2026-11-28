import { expect, test } from '@playwright/test';

test('patient corrects spoken intake, confirms read-back, and receives an OPD token', async ({ page }) => {
  await page.goto('/h/demo-ggh/register');
  const words = page.getByLabel('Your exact words');
  const save = page.getByRole('button', { name: 'Save this answer' });
  for (const answer of ['My name is Ramesh Nayak', '45', 'male', '98410 23456', 'Ganjam Odisha', 'Fever and body pain', '3 days']) {
    await words.fill(answer);
    await save.click();
  }
  await expect(page.getByText(/Ramesh Nayak, age 45/)).toBeVisible();
  await page.getByRole('button', { name: 'Change age' }).click();
  await words.fill('46');
  await save.click();
  await expect(page.getByText(/Ramesh Nayak, age 46/)).toBeVisible();
  await page.getByRole('button', { name: 'Yes, correct — get demo token' }).click();
  await expect(page).toHaveURL(/\/token\/SYN-OPD-/);
  await expect(page.getByText('General Medicine · Demo Room 14')).toBeVisible();
  await expect(page.getByText(/does not establish PM-JAY eligibility/)).toBeVisible();
});

test('danger phrase blocks the OPD token and directs the patient to human help', async ({ page }) => {
  await page.goto('/h/demo-ggh/register');
  await page.getByRole('button', { name: 'Change problem' }).click();
  await page.getByLabel('Your exact words').fill('I have chest pain');
  await page.getByRole('button', { name: 'Save this answer' }).click();
  await expect(page.locator('.danger-warning')).toContainText('seek emergency staff now');
  await expect(page.getByRole('button', { name: 'Yes, correct — get demo token' })).toHaveCount(0);
});

test('recognized speech is shown for review before it fills a registration field', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: class {
      lang = '';
      interimResults = false;
      onresult: ((event: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: (() => void) | null = null;
      start() { this.onresult?.({ results: [[{ transcript: 'My name is Ramesh Nayak' }]] }); }
    } });
  });
  await page.goto('/h/demo-ggh/register');
  await page.getByRole('button', { name: 'Speak my answer' }).click();
  await expect(page.getByLabel('Your exact words')).toHaveValue('My name is Ramesh Nayak');
  await expect(page.getByText('name: Still needed')).toBeVisible();
  await page.getByRole('button', { name: 'Save this answer' }).click();
  await expect(page.getByText('From: “My name is Ramesh Nayak”')).toBeVisible();
});
