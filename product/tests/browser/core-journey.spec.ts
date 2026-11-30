import { expect, test } from '@playwright/test';
import { pageAs } from './auth';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');

test('the inpatient case links doctor implant review, desk evidence, and stale-pack review', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  const desk = await pageAs(browser, 'desk', baseURL!);
  let page = admin;
  test.setTimeout(90_000);
  page = admin;
  await page.goto('/case/SYN-IPD-001');
  await page.getByRole('button', { name: 'Reset synthetic case' }).click();

  page = doctor;
  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact words").fill('We placed a 3 by 18 mm stent.');
  await page.getByRole('button', { name: 'Save proposed fact' }).click();
  await page.getByRole('button', { name: 'Confirm implant detail' }).click();

  page = desk;
  await page.goto('/desk/SYN-IPD-001');
  await page.getByLabel('Attach synthetic stent label').setInputFiles({ name: 'label.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Upload stent label' }).click();
  await page.getByLabel('Size printed on label').fill('3 by 28 mm');
  await page.getByLabel('Demo reviewer name').fill('Demo Mitra');
  await page.getByRole('button', { name: 'Review stent label' }).click();
  await expect(page.getByTestId('claim-stent-label')).toContainText('Conflict');

  page = doctor;
  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact words").fill('Correction: We placed a 3 by 28 mm stent.');
  await page.getByRole('button', { name: 'Save proposed fact' }).click();
  await expect(page.getByRole('status')).toContainText('Saved to the shared synthetic record.');
  await page.getByRole('button', { name: 'Confirm implant detail' }).click();
  await page.getByLabel('Demo doctor name').fill('Demo Doctor');
  await page.getByLabel('Demo registration number').fill('DEMO-123');
  await page.getByRole('button', { name: 'Acknowledge prepared claim' }).click();
  await expect(page.getByText('Claim acknowledgment: current')).toBeVisible();

  page = desk;
  await page.goto('/desk/SYN-IPD-001');
  await expect(page.getByRole('link', { name: 'Download prepared PDF' })).toBeVisible();
  expect((await desk.request.get('/api/visits/SYN-IPD-001/export')).headers()['content-type']).toBe('application/pdf');

  page = doctor;
  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact words").fill('Correction: We placed a 3 by 18 mm stent.');
  await page.getByRole('button', { name: 'Save proposed fact' }).click();
  await expect(page.getByRole('status')).toContainText('Saved to the shared synthetic record.');
  page = desk;
  await page.goto('/desk/SYN-IPD-001');
  await expect(page.getByRole('link', { name: 'Download prepared PDF' })).toHaveCount(0);
  expect((await desk.request.get('/api/visits/SYN-IPD-001/export')).status()).toBe(409);
});
