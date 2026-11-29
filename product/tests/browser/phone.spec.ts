import { expect, test, type Page } from '@playwright/test';

async function start(page: Page, caller = '9841023456') {
  await page.goto('/phone');
  await expect(page.getByText('A simulated call with voice prompts and keypad answers.')).toBeVisible();
  await page.getByLabel('Fictional caller number').fill(caller);
  await page.getByLabel(/I will use fictional details only/).check();
  await page.getByRole('button', { name: 'Start simulated call' }).click();
  await expect(page.getByText('Step: Choose language')).toBeVisible();
}

test('phone simulator makes draft status and consent refusal visible', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Key 2' }).click();
  await expect(page.getByText('Step: Consent')).toBeVisible();
  await expect(page.getByText('Draft translation · needs local review')).toBeVisible();
  await page.getByRole('button', { name: 'Key 2' }).click();
  await expect(page.getByText('Step: Call ended')).toBeVisible();
  await expect(page.getByText('Call ended', { exact: true })).toBeVisible();
  await expect(page.getByText(/Registration complete/)).toHaveCount(0);
});

test('phone simulator completes a synthetic registration and shows a simulated sign-in message', async ({ page }) => {
  await start(page, '9841023499');
  await page.getByRole('button', { name: 'Key 1' }).click();
  await expect(page.getByText('Step: Consent')).toBeVisible();
  await page.getByRole('button', { name: 'Key 1' }).click();

  async function say(words: string) {
    const prompt = page.locator('p[lang][aria-live="polite"]');
    await expect(page.getByLabel('Your exact words')).toBeVisible();
    const previous = await prompt.textContent();
    await page.getByLabel('Your exact words').fill(words);
    await page.getByRole('button', { name: 'Send reviewed words' }).click();
    await expect(prompt).not.toHaveText(previous ?? '');
  }
  await say('My name is Leela Raman');
  await page.getByRole('button', { name: 'Key 5' }).click();
  await page.getByRole('button', { name: 'Key 2' }).click();
  await page.getByRole('button', { name: 'Hash, finish entry' }).click();
  await say('female');
  await page.getByRole('button', { name: 'Star, use caller number' }).click();
  await say('Ganjam Odisha');
  await say('fever');
  await say('4 days');
  await expect(page.getByText('Step: Read back')).toBeVisible();
  await page.getByRole('button', { name: 'Key 1' }).click();
  await expect(page.getByRole('heading', { name: 'Registration complete' })).toBeVisible();
  await expect(page.getByText('Simulated SMS — nothing was sent')).toBeVisible();
  await expect(page.getByText(/P-\d{7}/)).toBeVisible();
});

test('phone simulator keeps recognised or typed words for explicit review', async ({ page }) => {
  await start(page);
  await page.getByRole('button', { name: 'Key 1' }).click();
  await expect(page.getByText('Step: Consent')).toBeVisible();
  await page.getByRole('button', { name: 'Key 1' }).click();
  await expect(page.getByText('Step: Answer one question')).toBeVisible();
  await page.getByLabel('Your exact words').fill('My name is Lakshmi Devi');
  await expect(page.getByLabel('Your exact words')).toHaveValue('My name is Lakshmi Devi');
  await page.getByRole('button', { name: 'Send reviewed words' }).click();
  await expect(page.getByText('Enter age, then press #')).toBeVisible();
  await page.getByRole('button', { name: 'Key 5' }).click();
  await page.getByRole('button', { name: 'Key 2' }).click();
  await expect(page.getByLabel('Keys entered')).toHaveText('52');
  await page.getByRole('button', { name: 'Hash, finish entry' }).click();
  await expect(page.getByLabel('Your exact words')).toBeVisible();
  await page.getByRole('button', { name: 'End call' }).click();
  await expect(page.getByText('Call ended. Unfinished call data is removed after 30 minutes.')).toBeVisible();
});
