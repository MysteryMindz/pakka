import { expect, test } from '@playwright/test';
import { authFile, pageAs } from './auth';
import { expectTokenIssued, openRegister } from './registration-helpers';

// Desk-assisted registration (desk signed in): no kiosk rate limit, and the consent records the desk user.
test.use({ storageState: authFile('desk') });

test('a confirmed registration reaches nurse and public board, then the token page shows it was called', async ({ page, browser, baseURL }) => {
  test.setTimeout(90_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset-registrations')).ok()).toBe(true);
  await openRegister(page);
  for (const answer of ['Ramesh Nayak', '45', 'male', '98410 23456', 'Ganjam Odisha', 'Fever', '3 days']) {
    await page.locator('#registration-words').fill(answer);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]')
      && (document.querySelector<HTMLTextAreaElement>('#registration-words')?.value ?? '') === '');
  }
  await page.getByRole('button', { name: 'Yes, correct' }).click();
  const issued = await expectTokenIssued(page, browser, baseURL!);
  const tokenPage = issued.tokenPage;
  await expect(tokenPage.getByRole('region', { name: 'Live token status' })).toContainText('Waiting for staff');

  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.goto('/nurse');
  await expect(nurse.getByText('GM-001 · Demo Room 14')).toBeVisible();
  await nurse.getByRole('button', { name: 'Call next token' }).click();
  await expect(nurse.getByRole('region', { name: 'Registration queue' }).getByRole('status')).toContainText('Called GM-001');
  await expect(tokenPage.getByRole('region', { name: 'Live token status' })).toContainText('Your token has been called');

  const board = await page.context().newPage();
  await board.goto('/board');
  await expect(board.getByText('Last called: GM-001')).toBeVisible();
  await expect(board.getByText('Ramesh Nayak')).toHaveCount(0);
});
