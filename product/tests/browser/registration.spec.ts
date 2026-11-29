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

test('danger words reach a nurse inbox and need explicit acknowledgment', async ({ page, request }) => {
  expect((await request.post('/api/demo/reset-registrations')).ok()).toBe(true);
  await page.goto('/h/demo-ggh/register');
  await page.getByRole('button', { name: 'Change problem' }).click();
  await page.getByLabel('Your exact words').fill('I have chest pain');
  await page.getByRole('button', { name: 'Save this answer' }).click();
  await expect(page.getByRole('status').filter({ hasText: 'Demo nurse alert sent' })).toBeVisible();
  const nurse = await page.context().newPage();
  await nurse.goto('/nurse');
  await expect(nurse.getByText('I have chest pain')).toBeVisible();
  await nurse.getByLabel('Demo nurse name').fill('Demo Nurse');
  await nurse.getByRole('button', { name: 'Acknowledge alert' }).click();
  await expect(nurse.getByText('Acknowledged by Demo Nurse')).toBeVisible();
});

test('failed alert delivery is stated clearly while the emergency warning remains visible', async ({ page }) => {
  await page.route('**/api/safety-alerts', async route => {
    if (route.request().method() === 'POST') await route.fulfill({ status: 503, contentType: 'application/json', body: '{"error":"offline"}' });
    else await route.continue();
  });
  await page.goto('/h/demo-ggh/register');
  await page.getByRole('button', { name: 'Change problem' }).click();
  await page.getByLabel('Your exact words').fill('I have chest pain');
  await page.getByRole('button', { name: 'Save this answer' }).click();
  await expect(page.locator('.danger-warning')).toContainText('seek emergency staff now');
  await expect(page.getByRole('status').filter({ hasText: 'not delivered' })).toBeVisible();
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

test('hospital voice questions show only source-bounded demo answers', async ({ page }) => {
  await page.goto('/h/demo-ggh/ask');
  await page.getByLabel('Ask in your own words').fill('Where is the pharmacy?');
  await page.getByRole('button', { name: 'Get answer' }).click();
  await expect(page.getByText(/Demo Counter 3 on the ground floor/)).toBeVisible();
  await expect(page.getByText(/Source: pharmacy · demo-ggh-/)).toBeVisible();
  await page.getByLabel('Ask in your own words').fill('Can I take extra tablets?');
  await page.getByRole('button', { name: 'Get answer' }).click();
  await expect(page.getByText(/I do not have that information/)).toBeVisible();
});

test('hospital question speech is reviewable before an answer is returned', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: class {
      lang = '';
      interimResults = false;
      onresult: ((event: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: (() => void) | null = null;
      start() { this.onresult?.({ results: [[{ transcript: 'Where is the lab?' }]] }); }
    } });
  });
  await page.goto('/h/demo-ggh/ask');
  await page.getByRole('button', { name: 'Speak my question' }).click();
  await expect(page.getByLabel('Ask in your own words')).toHaveValue('Where is the lab?');
  await expect(page.getByText(/Demo Room 104/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Get answer' }).click();
  await expect(page.getByText(/Demo Room 104/)).toBeVisible();
});
