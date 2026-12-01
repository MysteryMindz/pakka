import { expect, test } from './fixtures';
import { pageAs } from './auth';

test('a request entered before staff finish loading still finds its recipient, and editing clears the old recipient', async ({ browser, baseURL }) => {
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  let release!: () => void;
  const ready = new Promise<void>(resolve => { release = resolve; });
  await doctor.route('**/api/tasks?view=recipients', async route => { await ready; await route.continue(); });
  await doctor.goto('/tasks?visit=SYN-IPD-001');
  const words = doctor.getByLabel('Voice command or typed request');
  await words.fill('Send the missing stent detail to Test nurse, urgent');
  release();
  await expect(doctor.getByText('Review before sending')).toBeVisible();
  await expect(doctor.getByText('To:').locator('..')).toContainText('Test nurse');
  await expect(doctor.getByRole('combobox', { name: 'Priority', exact: true })).toHaveValue('urgent');
  await words.fill('Send the missing stent detail to an unknown employee');
  await expect(doctor.getByText('Review before sending')).toHaveCount(0);
  await expect(doctor.getByRole('combobox', { name: 'Priority', exact: true })).toHaveValue('normal');
  await expect(doctor.getByRole('alert').filter({ hasText: 'Name the exact employee' })).toBeVisible();
  // Urgency chosen in the field survives later edits to the words.
  const priority = doctor.getByRole('combobox', { name: 'Priority', exact: true });
  await priority.selectOption('urgent');
  await words.fill('Send the missing stent detail to Test nurse');
  await expect(priority).toHaveValue('urgent');
});
