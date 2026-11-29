import { expect, test } from '@playwright/test';
import { authFile, pageAs } from './auth';

test.use({ storageState: authFile('doctor') });

test('doctor reviews a dictated implant detail and it persists after refresh', async ({ page, browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset')).ok()).toBe(true);
  await page.goto('/doctor/SYN-IPD-001');
  const implant = page.getByRole('region', { name: 'Inpatient implant and claim record' });
  await implant.getByLabel("Doctor's exact words").fill('We placed a 3 by 18 mm stent.');
  await expect(implant.getByText('3 × 18 mm')).toBeVisible();
  await implant.getByRole('button', { name: 'Save proposed fact' }).click();
  await expect(implant.getByText('Proposed', { exact: true })).toBeVisible();
  await implant.getByRole('button', { name: 'Confirm implant detail' }).click();
  await expect(implant.getByText('Confirmed', { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('region', { name: 'Inpatient implant and claim record' }).getByText('Confirmed', { exact: true })).toBeVisible();
});
