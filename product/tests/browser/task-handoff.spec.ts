import { expect, test, type Page } from '@playwright/test';
import { pageAs } from './auth';

const VISIT = 'SYN-IPD-001';

/** The parts of the shared case that drive the claim checklist. */
async function clinicalState(page: Page) {
  const response = await page.request.get(`/api/visits/${VISIT}`);
  expect(response.ok()).toBe(true);
  const snapshot = await response.json() as { encounter: unknown; attachments: unknown; outputs: unknown; acknowledgment: unknown };
  return JSON.stringify([snapshot.encounter, snapshot.attachments, snapshot.outputs, snapshot.acknowledgment]);
}

test('a task sent from the doctor case screen reaches the desk inbox and never changes the checklist', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset')).ok()).toBe(true);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  const desk = await pageAs(browser, 'desk', baseURL!);
  const before = await clinicalState(doctor);

  // Opened from the doctor's case screen, the task is already linked to this visit.
  await doctor.goto(`/doctor/${VISIT}`);
  await doctor.getByRole('link', { name: 'Send task to staff' }).click();
  await expect(doctor).toHaveURL(new RegExp(`/tasks\\?visit=${VISIT}$`));
  await expect(doctor.getByLabel('Case / visit ID')).toHaveValue(VISIT);

  // Typed here; dictation (Wispr Flow or the Speak button) fills the same box. The stamp keeps runs apart.
  const stamp = `check ${Date.now()}`;
  await doctor.getByLabel('Voice command or typed request').fill(`Send to Test desk: please upload and review the actual stent label, ${stamp}`);
  const review = doctor.getByText('Review before sending').locator('..');
  await expect(review).toContainText('To: Test desk · desk');
  await expect(review).toContainText(`Case: ${VISIT}`);
  await expect(review).toContainText(stamp);
  await doctor.getByRole('button', { name: 'Confirm and send task' }).click();
  await expect(doctor.getByRole('status')).toContainText('Task sent');

  // The recipient sees it in their inbox and works it through.
  await desk.goto('/tasks');
  const card = desk.getByRole('article').filter({ hasText: stamp });
  await expect(card).toContainText('From Test doctor · doctor');
  await expect(card).toContainText(VISIT);
  await card.getByRole('button', { name: 'Acknowledge' }).click();
  await expect(card).toContainText('acknowledged');
  await card.getByRole('button', { name: 'Mark complete' }).click();
  await expect(card).toContainText('completed');

  // Sending, acknowledging and completing a task changed nothing in the clinical record or checklist.
  expect(await clinicalState(doctor)).toBe(before);
  await desk.goto(`/desk/${VISIT}`);
  await expect(desk.getByTestId('claim-implant-size')).toContainText('Missing');
  await expect(desk.getByTestId('claim-stent-label')).toContainText('Missing');
});

test('viewing a case creates no tasks; the desk hands the question over explicitly; confirming closes it', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset')).ok()).toBe(true);
  const doctor = await pageAs(browser, 'doctor', baseURL!);
  const desk = await pageAs(browser, 'desk', baseURL!);
  type Task = { id: string; encounterId: string; title: string; status: string; source: string };
  const openAnswerTasks = async () => ((await (await doctor.request.get('/api/tasks?view=inbox')).json()) as { tasks: Task[] }).tasks
    .filter(task => task.encounterId === VISIT && task.source === 'workflow' && task.title === 'Answer the missing clinical detail' && ['sent', 'acknowledged'].includes(task.status));
  const allTasks = async () => ((await (await doctor.request.get('/api/tasks?view=inbox')).json()) as { tasks: Task[] }).tasks.length;

  // The desk screen polls the case every 4 s: reading must not create anything.
  const countBefore = await allTasks();
  await desk.goto(`/desk/${VISIT}`);
  await expect(desk.getByTestId('claim-implant-size')).toContainText('Missing');
  await desk.waitForTimeout(5_000);
  expect(await allTasks()).toBe(countBefore);

  // An explicit handoff puts the focused question in the doctor's inbox (only one doctor account exists here).
  await desk.getByRole('button', { name: "Send to the doctor's task inbox" }).click();
  await expect(desk.getByRole('status')).toContainText(/Test doctor's task inbox/);
  expect(await openAnswerTasks()).toHaveLength(1);

  // Once the doctor answers and confirms, that handoff closes itself; the checklist is what changed it, not the task.
  await doctor.goto(`/doctor/${VISIT}`);
  await doctor.getByLabel("Doctor's exact words").fill('We placed a 3 by 18 mm stent.');
  await doctor.getByRole('button', { name: 'Save proposed fact' }).click();
  await doctor.getByRole('button', { name: 'Confirm implant detail' }).click();
  await expect(doctor.getByTestId('doctor-claim-implant-size')).toContainText('Ready');
  expect(await openAnswerTasks()).toHaveLength(0);
});

test('the desk case screen opens Tasks linked to its visit', async ({ browser, baseURL }) => {
  const desk = await pageAs(browser, 'desk', baseURL!);
  await desk.goto(`/desk/${VISIT}`);
  await desk.getByRole('link', { name: 'Send task to staff' }).click();
  await expect(desk).toHaveURL(new RegExp(`/tasks\\?visit=${VISIT}$`));
  await expect(desk.getByLabel('Case / visit ID')).toHaveValue(VISIT);
});
