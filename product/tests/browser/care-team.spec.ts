import { expect, test, type Page } from '@playwright/test';
import { pageAs } from './auth';

const VISIT = 'SYN-IPD-001';
type Task = { encounterId: string; title: string; status: string; source: string };

async function clinicalState(page: Page) {
  const snapshot = await (await page.request.get(`/api/visits/${VISIT}`)).json() as { encounter: unknown; attachments: unknown; outputs: unknown };
  return JSON.stringify([snapshot.encounter, snapshot.attachments, snapshot.outputs]);
}
async function openTasks(page: Page, title: string) {
  const { tasks } = await (await page.request.get('/api/tasks?view=inbox')).json() as { tasks: Task[] };
  return tasks.filter(task => task.encounterId === VISIT && task.source === 'workflow' && task.title === title && ['sent', 'acknowledged'].includes(task.status));
}

test('nurse assigns the treating doctor, a Mitra takes the case, and handoffs follow the care team without touching the checklist', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset')).ok()).toBe(true);
  for (const role of ['doctor', 'desk']) expect((await admin.request.post(`/api/visits/${VISIT}/care-team`, { data: { role, userId: null } })).ok()).toBe(true);
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  const desk = await pageAs(browser, 'desk', baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  const before = await clinicalState(admin);

  // The nurse names the treating doctor on the nurse case screen.
  await nurse.goto(`/nurse/visit/${VISIT}`);
  const nurseDoctor = nurse.getByTestId('care-team-doctor');
  await expect(nurseDoctor).toContainText('Not assigned');
  await nurseDoctor.getByLabel('Choose treating doctor').selectOption({ label: 'Test doctor' });
  await nurseDoctor.getByRole('button', { name: 'Assign treating doctor' }).click();
  await expect(nurseDoctor).toContainText('Test doctor');
  await expect(nurse.getByTestId('care-team-desk').getByRole('button')).toHaveCount(0); // a nurse cannot set the Mitra

  // The Mitra takes the case on the desk screen; they cannot assign another Mitra.
  await desk.goto(`/desk/${VISIT}`);
  await expect(desk.getByTestId('care-team-doctor')).toContainText('Test doctor');
  await desk.getByRole('button', { name: 'Assign this case to me' }).click();
  await expect(desk.getByTestId('care-team-desk')).toContainText('Test desk · you');
  const refused = await desk.request.post(`/api/visits/${VISIT}/care-team`, { data: { role: 'desk', userId: 'someone-else' } });
  expect(refused.status()).toBe(403);

  // The question goes to the assigned doctor.
  await desk.getByRole('button', { name: "Send to the doctor's task inbox" }).click();
  await expect(desk.getByRole('status')).toContainText(/Test doctor's task inbox/);
  expect(await openTasks(doctor, 'Answer the missing clinical detail')).toHaveLength(1);

  // Assignments changed no clinical data.
  expect(await clinicalState(admin)).toBe(before);

  // The doctor confirms: their task closes and the next step goes to the assigned Mitra.
  await doctor.goto(`/doctor/${VISIT}`);
  await doctor.getByLabel("Doctor's exact words").fill('We placed a 3 by 18 mm stent.');
  await doctor.getByRole('button', { name: 'Save proposed fact' }).click();
  await doctor.getByRole('button', { name: 'Confirm implant detail' }).click();
  await expect(doctor.getByTestId('doctor-claim-implant-size')).toContainText('Ready');
  expect(await openTasks(doctor, 'Answer the missing clinical detail')).toHaveLength(0);
  expect(await openTasks(desk, 'Attach the required stent document')).toHaveLength(1);
});
