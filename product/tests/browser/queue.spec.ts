import { expect, test } from '@playwright/test';

test('a confirmed registration reaches nurse and public board, then patient sees called state', async ({ page, request }) => {
  expect((await request.post('/api/demo/reset-registrations')).ok()).toBe(true);
  await page.goto('/h/demo-ggh/register');
  for (const answer of ['Ramesh Nayak', '45', 'male', '98410 23456', 'Ganjam Odisha', 'Fever', '3 days']) {
    await page.locator('#registration-words').fill(answer);
    await page.getByRole('button', { name: 'Send', exact: true }).click();
    await page.waitForFunction(() => !document.querySelector('[aria-busy="true"]')
      && (document.querySelector<HTMLTextAreaElement>('#registration-words')?.value ?? '') === '');
  }
  await page.getByRole('button', { name: 'Yes, correct' }).click();
  await expect(page).toHaveURL(/\/token\/SYN-OPD-/, { timeout: 20_000 }); // first dev compile of the token page is slow
  await expect(page.getByRole('region', { name: 'Live token status' })).toContainText('Waiting for staff');

  const nurse = await page.context().newPage();
  await nurse.goto('/nurse');
  await expect(nurse.getByText('GM-001 · Demo Room 14')).toBeVisible();
  await nurse.getByRole('button', { name: 'Call next token' }).click();
  await expect(nurse.getByRole('region', { name: 'Registration queue' }).getByRole('status')).toContainText('Called GM-001');
  await expect(page.getByRole('region', { name: 'Live token status' })).toContainText('Your token has been called');

  const board = await page.context().newPage();
  await board.goto('/board');
  await expect(board.getByText('Last called: GM-001')).toBeVisible();
  await expect(board.getByText('Ramesh Nayak')).toHaveCount(0);
});
