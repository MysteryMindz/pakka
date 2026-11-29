import { expect, test } from '@playwright/test';

test('a voice-reviewed care question is answered from the current instruction, while unknown questions reach the doctor', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: class {
      lang = '';
      interimResults = false;
      onresult: ((event: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: (() => void) | null = null;
      start() { this.onresult?.({ results: [[{ transcript: 'How many days?' }]] }); }
    } });
  });
  await page.goto('/case/SYN-IPD-001');
  await page.getByRole('button', { name: 'Reset synthetic case' }).click();
  await page.goto('/patient/SYN-IPD-001');
  const patientQuestions = page.getByRole('region', { name: 'My care plan questions' });
  await patientQuestions.getByLabel('Your exact question').fill('How many days?');
  await patientQuestions.getByRole('button', { name: 'Check confirmed plan' }).click();
  await expect(patientQuestions).toContainText('Question saved for the doctor');

  await page.goto('/doctor/SYN-IPD-001');
  await expect(page.getByRole('region', { name: 'Patient questions for doctor' })).toContainText('How many days?');
  await page.getByLabel("Doctor's exact instruction").fill('Take DemoMed 10 mg, one tablet three times a day for two days.');
  await page.getByRole('button', { name: 'Save instruction proposal' }).click();
  await page.getByRole('button', { name: 'Confirm all instruction details' }).click();
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(page.getByText('Patient playback: current')).toBeVisible();

  await page.goto('/patient/SYN-IPD-001');
  await patientQuestions.getByRole('button', { name: 'Speak a care question' }).click();
  await expect(patientQuestions.getByLabel('Your exact question')).toHaveValue('How many days?');
  await expect(patientQuestions).toContainText('Review the recognized question');
  await patientQuestions.getByRole('button', { name: 'Check confirmed plan' }).click();
  await expect(patientQuestions).toContainText('two days');
  await expect(patientQuestions).toContainText('Exact doctor words');
  await patientQuestions.getByLabel('Your exact question').fill('Which tablet after food?');
  await patientQuestions.getByRole('button', { name: 'Check confirmed plan' }).click();
  await expect(patientQuestions).toContainText('Question saved for the doctor');
  await page.goto('/doctor/SYN-IPD-001');
  await expect(page.getByRole('region', { name: 'Patient questions for doctor' })).toContainText('Which tablet after food?');

  await page.getByLabel("Doctor's exact instruction").fill('Take DemoMed 10 mg, one tablet twice a day for two days after food.');
  await page.getByRole('button', { name: 'Save instruction proposal' }).click();
  await page.goto('/patient/SYN-IPD-001');
  await patientQuestions.getByLabel('Your exact question').fill('How many times a day?');
  await patientQuestions.getByRole('button', { name: 'Check confirmed plan' }).click();
  await expect(patientQuestions).toContainText('Question saved for the doctor');
  await page.goto('/doctor/SYN-IPD-001');
  await page.getByRole('button', { name: 'Confirm all instruction details' }).click();
  await page.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(page.getByText('Patient playback: current')).toBeVisible();
  await page.goto('/patient/SYN-IPD-001');
  await patientQuestions.getByLabel('Your exact question').fill('Which tablet after food?');
  await patientQuestions.getByRole('button', { name: 'Check confirmed plan' }).click();
  await expect(patientQuestions).toContainText('DemoMed 10 mg after food');
});
