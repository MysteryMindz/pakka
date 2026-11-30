import AxeBuilder from '@axe-core/playwright';
import { expect, test } from '@playwright/test';
import { pageAs } from './auth';

test('the Pakka assistant answers from the record, opens pages and prepares a task that takes one tap', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset', { data: { id: 'SYN-IPD-001' } })).ok()).toBe(true);
  const desk = await pageAs(browser, 'desk', baseURL!);
  await desk.goto('/desk/SYN-IPD-001');
  await desk.getByRole('button', { name: 'Pakka assistant' }).click();
  const panel = desk.getByTestId('assistant');
  await expect(panel).toBeVisible();
  const axe = await new AxeBuilder({ page: desk }).include('#pakka-assistant').withTags(['wcag2a', 'wcag2aa']).analyze();
  expect(axe.violations.map(item => item.id)).toEqual([]);

  await panel.getByLabel('Your request').fill('What is missing on IPD-001?');
  await panel.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(panel.getByTestId('assistant-reply')).toContainText('SYN-IPD-001');

  await panel.getByLabel('Your request').fill('Send the missing stent detail for IPD-001 to Test doctor, urgent');
  await panel.getByRole('button', { name: 'Ask', exact: true }).click();
  const card = panel.getByTestId('assistant-action');
  await expect(card).toContainText('Send a task to Test doctor');
  // Nothing is sent until the tap.
  await card.getByRole('button', { name: 'Send task' }).click();
  await expect(card).toContainText('Sent to Test doctor');

  await panel.getByLabel('Your request').fill('Open the admission form for IPD-002');
  await panel.getByRole('button', { name: 'Ask', exact: true }).click();
  await expect(desk).toHaveURL(/\/forms\/admission\/SYN-IPD-002/);
});
