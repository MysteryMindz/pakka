import { expect, test } from '@playwright/test';
import { authFile } from './auth';
import { fakeSpeech, queueSpeech } from './fake-speech';
import { openRegister } from './registration-helpers';

// Desk-assisted registration (no kiosk rate limit), answered by voice with hands-free on (the default).
test.use({ storageState: authFile('desk') });

test('hands-free registration: one tap on the microphone, then every answer is sent after a visible countdown', async ({ page }) => {
  test.setTimeout(150_000);
  await fakeSpeech(page);
  await openRegister(page);
  for (const words of ['My name is Ramesh Nayak', '45', 'male', '98410 23456', 'Ganjam Odisha', 'fever', '3 days']) await queueSpeech(page, words);
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  // The words are shown with a countdown before they go: the patient can still stop and change them.
  await expect(page.getByTestId('auto-send')).toContainText(/Sending in [1-3]/);
  await expect(page.locator('#registration-words')).toHaveValue('My name is Ramesh Nayak');
  await expect(page.getByRole('heading', { name: 'Is this correct?' })).toBeVisible({ timeout: 120_000 });
  await expect(page.getByText(/Ramesh Nayak, age 45/)).toBeVisible();
  expect(await page.evaluate(() => (window as unknown as { __listens: number }).__listens)).toBe(7);
  // The read-back still needs the patient's own "Yes, correct": nothing is confirmed by itself.
  await page.waitForTimeout(4000);
  await expect(page.getByRole('heading', { name: 'Is this correct?' })).toBeVisible();
});

test('hands-free: Stop keeps the words for editing and sends nothing', async ({ page }) => {
  await fakeSpeech(page);
  await openRegister(page);
  await queueSpeech(page, 'My name is Ramesh Nayak');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await page.getByRole('button', { name: 'Stop, I want to change it' }).click();
  await expect(page.getByTestId('auto-send')).toHaveCount(0);
  await page.waitForTimeout(4000);
  await expect(page.locator('[data-field="name"]')).toContainText('Still needed');
  await page.locator('#registration-words').fill('My name is Ramesh Naik');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(page.locator('[data-field="name"]')).toContainText('Ramesh Naik');
});

test('hands-free: speaking again while the words wait adds to them and holds the countdown', async ({ page }) => {
  await fakeSpeech(page);
  await openRegister(page);
  // The answer is cut off part-way: the first words wait with a countdown.
  await queueSpeech(page, 'My name is');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(page.getByTestId('auto-send')).toBeVisible();
  await expect(page.locator('#registration-words')).toHaveValue('My name is');
  // Tapping Speak again stops the countdown, so nothing half-said is sent...
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(page.getByTestId('auto-send')).toHaveCount(0);
  // ...and the rest of the answer joins the words already heard instead of replacing them.
  await queueSpeech(page, 'Ramesh Nayak');
  await expect(page.locator('#registration-words')).toHaveValue('My name is Ramesh Nayak');
  await expect(page.locator('[data-field="name"]')).toContainText('Ramesh Nayak', { timeout: 20_000 });
});
