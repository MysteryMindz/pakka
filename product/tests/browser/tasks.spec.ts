import { expect, test } from '@playwright/test';
import { pageAs } from './auth';

test('doctor sends a confirmed voice-style task and the recipient completes it', async ({ browser, baseURL }) => {
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.goto('/tasks?visit=SYN-IPD-001');
  await doctor.getByLabel('Voice command or typed request').fill('Send the missing stent detail to Test nurse');
  await expect(doctor.getByText('Review before sending')).toBeVisible();
  await expect(doctor.getByText('To:').locator('..')).toContainText('Test nurse');
  await expect(doctor.getByText('Case:').locator('..')).toContainText('SYN-IPD-001');
  await doctor.getByRole('button', { name: 'Confirm and send task' }).click();
  await expect(doctor.getByText('Task sent and added to the recipient’s inbox.')).toBeVisible();

  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.goto('/tasks');
  const task = nurse.locator('article').filter({ hasText: 'missing stent detail' }).first();
  await expect(task).toBeVisible();
  await expect(task).toContainText('From Test doctor');
  await task.getByRole('button', { name: 'Acknowledge' }).click();
  await task.getByRole('button', { name: 'Mark complete' }).click();
  await expect(task.getByText('completed')).toBeVisible();
});
