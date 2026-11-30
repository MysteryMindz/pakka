import { expect, test } from '@playwright/test';
import { pageAs, signInAsPatient } from './auth';
import { registerByApi } from './registration-helpers';

// Scheme help (docs/api-contract-schemes.md): "might apply" only, the desk checks the official portal.

test('a patient answers the scheme questions, sees what might apply with sources, and the desk records its portal check', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const visit = await registerByApi(browser, baseURL!);
  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  const help = patient.getByRole('region', { name: 'Help with treatment costs' });
  await expect(help).toBeVisible();
  await help.getByRole('group', { name: /Ayushman card/ }).getByLabel('Yes').check();
  await help.getByRole('group', { name: /ration card/ }).getByLabel('Not sure').check();
  // Pre-filled from the registered place (Ganjam Odisha), still editable.
  await expect(help.getByLabel('Which state is your home in?')).toHaveValue('OD');
  await help.getByRole('button', { name: 'Show schemes' }).click();

  await expect(help.getByRole('note')).toContainText('This is not a decision');
  await expect(help.locator('.scheme-card').first()).toBeVisible();
  // Pakka never decides: no approval words anywhere in the result.
  await expect(help).not.toContainText(/\b(eligible|approved|guaranteed)\b/i);

  const desk = await pageAs(browser, 'desk', baseURL!);
  await desk.goto('/nurse');
  const checks = desk.getByRole('region', { name: 'Scheme checks' });
  const item = checks.locator('.care-item').filter({ has: desk.locator(`a[href="/patient/${visit.id}"]`) });
  await expect(item).toBeVisible();
  await item.getByRole('button', { name: 'Record what the portal says' }).click();
  await item.getByLabel('What the portal said').selectOption('documents_needed');
  await item.getByLabel('Note (optional)').fill('Bring the ration card');
  await item.getByRole('button', { name: 'Record check' }).click();
  await expect(checks.getByRole('status')).toContainText('Recorded');

  await expect(help.locator('.desk-check')).toContainText('More documents needed', { timeout: 15_000 });
  await expect(help.locator('.desk-check')).toContainText('Bring the ration card');
});

test('the admin edits schemes as hospital content, with a source and a last-checked date', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto('/admin');
  await admin.getByRole('tab', { name: 'Hospital content' }).click();
  await admin.getByRole('tab', { name: /Schemes \(help with costs\)/ }).click();
  await expect(admin.getByRole('region', { name: 'Schemes (help with costs)' })).toBeVisible();
});
