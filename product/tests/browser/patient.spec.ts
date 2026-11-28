import { expect, test } from '@playwright/test';

test('doctor publishes a synthetic instruction and correction silences old patient playback', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: class {
      lang = '';
      interimResults = false;
      onresult: ((event: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: (() => void) | null = null;
      start() { this.onresult?.({ results: [[{ transcript: 'DemoMed 10 mg, one tablet twice a day for two days.' }]] }); }
    } });
  });
  await page.goto('/case/SYN-IPD-001');
  await page.getByRole('button', { name: 'Reset synthetic case' }).click();
  await page.goto('/patient/SYN-IPD-001');
  await expect(page.getByText('No current doctor-confirmed instruction is ready.')).toBeVisible();

  await page.goto('/doctor/SYN-IPD-001');
  await page.getByLabel("Doctor's exact instruction").fill('Take DemoMed 10 mg, one tablet three times a day for two days.');
  await page.getByRole('button', { name: 'Save instruction proposal' }).click();
  await expect(page.getByRole('button', { name: 'Confirm all instruction details' })).toBeVisible();
  await page.getByRole('button', { name: 'Confirm all instruction details' }).click();
  await expect(page.getByRole('button', { name: 'Publish for patient playback' })).toBeEnabled();
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(page.getByText('Patient playback: current')).toBeVisible();

  await page.goto('/patient/SYN-IPD-001');
  await expect(page.getByText('Take one tablet of DemoMed 10 mg three times a day for two days.')).toBeVisible();
  await page.getByRole('button', { name: 'Speak my repeat-back' }).click();
  await expect(page.getByLabel('Your exact words')).toHaveValue('DemoMed 10 mg, one tablet twice a day for two days.');
  await page.getByRole('button', { name: 'Save repeat-back for doctor' }).click();
  await expect(page.getByText('Difference for doctor review')).toBeVisible();

  await page.goto('/doctor/SYN-IPD-001');
  await expect(page.getByText('Different: frequency')).toBeVisible();
  await page.getByLabel("Doctor's exact instruction").fill('Take DemoMed 10 mg, one tablet twice a day for two days.');
  await page.getByRole('button', { name: 'Save instruction proposal' }).click();
  await expect(page.getByText('Patient playback: stale')).toBeVisible();
  await page.goto('/patient/SYN-IPD-001');
  await expect(page.getByText('No current doctor-confirmed instruction is ready.')).toBeVisible();
});
