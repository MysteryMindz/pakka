import { expect, test } from '@playwright/test';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');

test('one synthetic visit links doctor, patient, desk, and stale-pack review', async ({ page, request }) => {
  test.setTimeout(90_000);
  await page.goto('/case/SYN-IPD-001');
  await page.getByRole('button', { name: 'Reset synthetic case' }).click();

  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact instruction").fill('Take DemoMed 10 mg, one tablet three times a day for two days.');
  await page.getByRole('button', { name: 'Save instruction proposal' }).click();
  await page.getByRole('button', { name: 'Confirm all instruction details' }).click();
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(page.getByText('Patient playback: current')).toBeVisible();

  await page.goto('/patient/SYN-IPD-001');
  await expect(page.getByText('Take one tablet of DemoMed 10 mg three times a day for two days.')).toBeVisible();
  await page.getByLabel('Your exact words').fill('DemoMed 10 mg, one tablet twice a day for two days.');
  await page.getByRole('button', { name: 'Save repeat-back for doctor' }).click();
  await expect(page.getByText('Difference for doctor review')).toBeVisible();

  await page.goto('/doctor/SYN-IPD-001');
  await expect(page.getByText('Different: frequency')).toBeVisible();
  await page.getByLabel("Doctor's exact words").fill('We placed a 3 by 18 mm stent.');
  await page.getByRole('button', { name: 'Save proposed fact' }).click();
  await page.getByRole('button', { name: 'Confirm implant detail' }).click();

  await page.goto('/desk/SYN-IPD-001');
  await page.getByLabel('Attach synthetic stent label').setInputFiles({ name: 'label.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Upload label' }).click();
  await page.getByLabel('Size printed on label').fill('3 by 28 mm');
  await page.getByLabel('Demo reviewer name').fill('Demo Mitra');
  await page.getByRole('button', { name: 'Review label' }).click();
  await expect(page.getByTestId('claim-stent-label')).toContainText('Conflict');

  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact words").fill('Correction: We placed a 3 by 28 mm stent.');
  await page.getByRole('button', { name: 'Save proposed fact' }).click();
  await expect(page.getByRole('status')).toContainText('Saved to the shared synthetic record.');
  await page.getByRole('button', { name: 'Confirm implant detail' }).click();
  await page.getByLabel('Demo doctor name').fill('Demo Doctor');
  await page.getByLabel('Demo registration number').fill('DEMO-123');
  await page.getByRole('button', { name: 'Acknowledge prepared claim' }).click();
  await expect(page.getByText('Claim acknowledgment: current')).toBeVisible();

  await page.goto('/desk/SYN-IPD-001');
  await expect(page.getByRole('link', { name: 'Download prepared PDF' })).toBeVisible();
  expect((await request.get('/api/visits/SYN-IPD-001/export')).headers()['content-type']).toBe('application/pdf');

  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact words").fill('Correction: We placed a 3 by 18 mm stent.');
  await page.getByRole('button', { name: 'Save proposed fact' }).click();
  await expect(page.getByRole('status')).toContainText('Saved to the shared synthetic record.');
  await page.goto('/desk/SYN-IPD-001');
  await expect(page.getByRole('link', { name: 'Download prepared PDF' })).toHaveCount(0);
  expect((await request.get('/api/visits/SYN-IPD-001/export')).status()).toBe(409);
});
