import { expect, test } from './fixtures';
import { pageAs, signInAsPatient } from './auth';
import { registerByApi } from './registration-helpers';

test('the reported numeric prescription and x-separated BP can be reviewed, saved and read by the patient', async ({ browser, baseURL }) => {
  const visit = await registerByApi(browser, baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.goto(`/doctor/${visit.id}`);
  const words = 'Paracetamol 500 mg: 1 tablet 3 times a day after food for 5 days.';
  await doctor.getByLabel('Dictated notes').fill(words);
  await doctor.getByRole('button', { name: 'Structure notes', exact: true }).click();
  const proposed = doctor.getByRole('region', { name: 'Proposed items' });
  await expect(proposed).toContainText('Paracetamol 500 mg');
  await expect(proposed).toContainText('3 times a day');
  const confirm = proposed.getByRole('button', { name: 'Confirm 1 item', exact: true });
  await expect(confirm).toBeDisabled();
  for (const checkbox of await proposed.getByRole('checkbox').all()) await checkbox.check();
  await confirm.click();
  await expect(doctor.getByRole('region', { name: 'Saved care plan' })).toContainText('Paracetamol 500 mg');
  await doctor.getByRole('button', { name: 'Publish for patient playback' }).click();
  await expect(doctor.getByRole('region', { name: 'Saved care plan' })).toContainText('Patient playback: current');
  const vitals = doctor.getByRole('region', { name: 'Vitals', exact: true });
  await vitals.getByLabel('Readings, in your words').fill('BP 130 × 70');
  await vitals.getByRole('button', { name: 'Check readings' }).click();
  await expect(vitals.getByLabel('Readings to save')).toContainText('130/70');
  await vitals.getByRole('button', { name: 'Save 1 reading', exact: true }).click();
  await expect(vitals.getByLabel('Latest readings')).toContainText('130/70');
  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  await expect(patient.getByRole('region', { name: 'Your care plan' })).toContainText('Paracetamol');
  await expect(patient.getByRole('region', { name: 'Your care plan' })).toContainText('three times');
});

test('a failed confirmation after the first fact saves can be retried without a duplicate-fact dead end', async ({ browser, baseURL }) => {
  const visit = await registerByApi(browser, baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.goto(`/doctor/${visit.id}`);
  await doctor.getByLabel('Dictated notes').fill('CBC today. Review after 5 days.');
  await doctor.getByRole('button', { name: 'Structure notes', exact: true }).click();
  const proposed = doctor.getByRole('region', { name: 'Proposed items' });
  await expect(proposed).toContainText('CBC');
  for (const checkbox of await proposed.getByRole('checkbox').all()) await checkbox.check();
  let failOnce = true;
  await doctor.route(`**/api/visits/${visit.id}/commands`, async route => {
    const request = route.request().postDataJSON();
    if (failOnce && request.command.type === 'confirm') {
      failOnce = false;
      await route.fulfill({ status: 503, contentType: 'application/json', body: JSON.stringify({ error: 'Temporary confirmation outage.' }) });
    } else await route.continue();
  });
  await proposed.getByRole('button', { name: 'Confirm 2 items', exact: true }).click();
  await expect(doctor.getByRole('status').filter({ hasText: 'Temporary confirmation outage' })).toBeVisible();
  await proposed.getByRole('button', { name: 'Confirm 2 items', exact: true }).click();
  await expect(proposed).toHaveCount(0);
  const saved = doctor.getByRole('region', { name: 'Saved care plan' });
  await expect(saved.locator('.care-item')).toHaveCount(2);
  await expect(saved.locator('.status.confirmed')).toHaveCount(2);
});
