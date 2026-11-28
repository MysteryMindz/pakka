import { expect, test } from '@playwright/test';

test('doctor reviews a dictated implant detail and it persists after refresh', async ({ page, request }) => {
  await request.post('/api/demo/reset');
  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact words").fill('We placed a 3 by 18 mm stent.');
  await expect(page.getByText('3 × 18 mm')).toBeVisible();
  await page.getByRole('button', { name: 'Save proposed fact' }).click();
  await expect(page.getByText('Proposed', { exact: true })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm implant detail' }).click();
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText('Confirmed', { exact: true })).toBeVisible();
});
