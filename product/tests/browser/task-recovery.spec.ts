import { expect, test } from '@playwright/test';
import { pageAs } from './auth';

test('a request entered before staff finish loading still finds its recipient, and editing clears the old recipient', async ({ browser, baseURL }) => {
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await doctor.route('**/api/tasks?view=recipients', async route => { await ready; await route.continue(); });
  await doctor.goto('/tasks?visit=SYN-IPD-001');
  const words = doctor.getByLabel('Voice command or typed request');
  await words.fill('Send the missing stent detail to Test nurse');
  release();
  await expect(doctor.getByText('Review before sending')).toBeVisible();
  await expect(doctor.getByText('To:').locator('..')).toContainText('Test nurse');
  await words.fill('Send the missing stent detail to an unknown employee');
  await expect(doctor.getByText('Review before sending')).toHaveCount(0);
  await expect(doctor.getByRole('alert').filter({ hasText: 'Name the exact employee' })).toBeVisible();
});
