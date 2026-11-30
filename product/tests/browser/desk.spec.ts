import { expect, test } from '@playwright/test';
import { pageAs } from './auth';
import { readFileSync } from 'node:fs';
import { PDFDocument } from 'pdf-lib';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');

test('Mitra reviews an actual sticker, sees a conflict, and clears it after doctor confirmation', async ({ browser, baseURL }, testInfo) => {
  test.setTimeout(120_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  const desk = await pageAs(browser, 'desk', baseURL!);
  let page = admin;
  page = admin;
  await page.goto('/case/SYN-IPD-001');
  await page.getByRole('button', { name: 'Reset synthetic case' }).click();
  page = desk;
  await page.goto('/desk/SYN-IPD-001');
  await expect(page.getByTestId('claim-stent-label')).toContainText('Missing');

  page = doctor;
  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact words").fill('We placed a 3 by 18 mm stent.');
  await page.getByRole('button', { name: 'Save proposed fact' }).click();
  await page.getByRole('button', { name: 'Confirm implant detail' }).click();

  page = desk;
  await page.goto('/desk/SYN-IPD-001');
  await expect(page.getByTestId('claim-implant-size')).toContainText('Ready');
  await expect(page.getByTestId('claim-stent-label')).toContainText('Missing');
  await page.getByLabel('Attach synthetic stent label').setInputFiles({ name: 'label.png', mimeType: 'image/png', buffer: png });
  await page.getByRole('button', { name: 'Upload stent label' }).click();
  await expect(page.getByTestId('claim-stent-label')).toContainText('Needs review');
  const downloaded = await desk.request.get('/api/visits/SYN-IPD-001/attachments/stent-label');
  expect(downloaded.ok()).toBe(true);
  expect(await downloaded.body()).toEqual(png);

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
  page = desk;
  await page.goto('/desk/SYN-IPD-001');
  await expect(page.getByTestId('claim-stent-label')).toContainText('Ready');
  await expect(page.getByText('Locally ready for clinician acknowledgment')).toBeVisible();

  page = doctor;
  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel('Demo doctor name').fill('Demo Doctor');
  await page.getByLabel('Demo registration number').fill('DEMO-123');
  await page.getByRole('button', { name: 'Acknowledge prepared claim' }).click();
  await expect(page.getByText('Claim acknowledgment: current')).toBeVisible();
  page = desk;
  await page.goto('/desk/SYN-IPD-001');
  const downloadEvent = page.waitForEvent('download');
  await page.getByRole('link', { name: 'Download prepared PDF' }).click();
  const download = await downloadEvent;
  expect(download.suggestedFilename()).toMatch(/revision-\d+\.pdf$/);
  await download.saveAs(testInfo.outputPath('pakka-claim-pack.pdf'));
  const pdfBytes = readFileSync(await download.path());
  expect(pdfBytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect((await PDFDocument.load(pdfBytes)).getPageCount()).toBeGreaterThan(0);

  await page.getByRole('button', { name: 'Remove stent label' }).click();
  await expect(page.getByTestId('claim-stent-label')).toContainText('Missing');
  await expect(page.getByText('Locally ready for clinician acknowledgment')).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Download prepared PDF' })).toHaveCount(0);
  expect((await desk.request.get('/api/visits/SYN-IPD-001/export')).status()).toBe(409);
});
