import { expect, test, type Page } from '@playwright/test';
import { PDFDocument } from 'pdf-lib';
import { readFileSync } from 'node:fs';
import { pageAs } from './auth';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');

async function choosePackage(desk: Page, id: string, label: string) {
  await desk.goto(`/desk/${id}`);
  await expect(desk.getByRole('heading', { name: 'Choose the package' })).toBeVisible();
  await desk.getByLabel('Claim package').selectOption({ label });
  await desk.getByRole('button', { name: 'Use this package' }).click();
  await expect(desk.getByText(label).first()).toBeVisible();
}

async function attachAndReview(desk: Page, region: string, name: string, fields: Record<string, string>) {
  const document = desk.getByRole('region', { name: region });
  await document.getByLabel(`Attach synthetic ${name}`).setInputFiles({ name: `${name.replace(/ /g, '-')}.png`, mimeType: 'image/png', buffer: png });
  await document.getByRole('button', { name: `Upload ${name}` }).click();
  await reviewAgain(desk, region, name, fields);
}

async function reviewAgain(desk: Page, region: string, name: string, fields: Record<string, string>) {
  const document = desk.getByRole('region', { name: region });
  for (const [label, value] of Object.entries(fields)) await document.getByLabel(label).fill(value);
  await document.getByLabel('Demo reviewer name').fill('Demo Mitra');
  await document.getByRole('button', { name: `Review ${name}` }).click();
}

async function signOffAndDownload(doctor: Page, desk: Page, id: string) {
  await doctor.goto(`/doctor/${id}`);
  await doctor.getByLabel('Demo doctor name').fill('Demo Doctor');
  await doctor.getByLabel('Demo registration number').fill('DEMO-123');
  await doctor.getByRole('button', { name: 'Acknowledge prepared claim' }).click();
  await expect(doctor.getByText('Claim acknowledgment: current')).toBeVisible();
  await desk.goto(`/desk/${id}`);
  const download = desk.waitForEvent('download');
  await desk.getByRole('link', { name: 'Download prepared PDF' }).click();
  const bytes = readFileSync(await (await download).path());
  expect(bytes.subarray(0, 5).toString()).toBe('%PDF-');
  expect((await PDFDocument.load(bytes)).getPageCount()).toBeGreaterThan(0);
}

test('cataract: the desk chooses the package, two answers are confirmed, a left/right mismatch is a conflict, then sign-off', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const id = 'SYN-IPD-002';
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset', { data: { id } })).ok()).toBe(true);
  const desk = await pageAs(browser, 'desk', baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);

  await choosePackage(desk, id, 'Cataract surgery with intraocular lens');
  for (const item of ['operated-eye', 'iol-power', 'iol-sticker', 'operation-note']) await expect(desk.getByTestId(`claim-${item}`)).toContainText('Missing');

  await doctor.goto(`/doctor/${id}`);
  const record = doctor.getByRole('region', { name: 'Inpatient claim record' });
  await expect(record.getByText('Questions from the Ayushman desk')).toBeVisible();
  await record.getByLabel("Doctor's exact words").fill('Surgery was on the right eye. We implanted a 21.5 dioptre lens.');
  await expect(record.getByText('21.5 D', { exact: true })).toBeVisible();
  await record.getByRole('button', { name: 'Save 2 proposed facts' }).click();
  await expect(doctor.getByRole('status')).toContainText('Saved to the shared synthetic record.');
  await expect(record.getByTestId('doctor-claim-operated-eye')).toContainText('Needs doctor confirmation');
  await record.getByRole('button', { name: 'Confirm operated eye' }).click();
  await record.getByRole('button', { name: 'Confirm lens power' }).click();
  await expect(record.getByTestId('doctor-claim-operated-eye')).toContainText('Ready');
  await expect(record.getByTestId('doctor-claim-iol-power')).toContainText('Ready');
  await expect(record.getByTestId('doctor-claim-iol-sticker')).toContainText('Missing');

  await desk.goto(`/desk/${id}`);
  await attachAndReview(desk, 'Actual intraocular lens sticker', 'lens sticker', { 'Power printed on sticker': '21.5 D' });
  await expect(desk.getByTestId('claim-iol-sticker')).toContainText('Ready');
  await attachAndReview(desk, 'Actual operation note', 'operation note', { 'Eye named in the operation note': 'Left eye' });
  await expect(desk.getByTestId('claim-operation-note')).toContainText('Conflict');
  await expect(desk.getByTestId('claim-operation-note')).toContainText('Operation note says Left eye; doctor says Right eye');
  await reviewAgain(desk, 'Actual operation note', 'operation note', { 'Eye named in the operation note': 'Right eye' });
  await expect(desk.getByTestId('claim-operation-note')).toContainText('Ready');
  await expect(desk.getByText('Locally ready for clinician acknowledgment')).toBeVisible();

  await signOffAndDownload(doctor, desk, id);
});

test('delivery: an unsure weight adds nothing; both record fields are checked against the doctor before sign-off', async ({ browser, baseURL }) => {
  test.setTimeout(150_000);
  const id = 'SYN-IPD-003';
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset', { data: { id } })).ok()).toBe(true);
  const desk = await pageAs(browser, 'desk', baseURL!);
  const doctor = await pageAs(browser, 'doctor', baseURL!);

  await choosePackage(desk, id, 'Delivery (vaginal or caesarean)');

  await doctor.goto(`/doctor/${id}`);
  const record = doctor.getByRole('region', { name: 'Inpatient claim record' });
  const words = record.getByLabel("Doctor's exact words");
  await words.fill('Delivered by caesarean section. The baby probably weighed 3 kg.');
  await expect(record.getByText('Proposed doctor-confirmed delivery mode from these words')).toBeVisible();
  await expect(record.getByText('Proposed doctor-confirmed birth weight')).toHaveCount(0);
  await words.fill('Delivered by caesarean section. The baby weighed 2.8 kg.');
  await expect(record.getByText('2800 g', { exact: true })).toBeVisible();
  await record.getByRole('button', { name: 'Save 2 proposed facts' }).click();
  await record.getByRole('button', { name: 'Confirm delivery mode' }).click();
  await record.getByRole('button', { name: 'Confirm birth weight' }).click();
  await expect(record.getByTestId('doctor-claim-birth-weight')).toContainText('Ready');

  await desk.goto(`/desk/${id}`);
  await attachAndReview(desk, 'Actual delivery record', 'delivery record', { 'Delivery mode in the record': 'Caesarean', 'Birth weight in the record': '2.9 kg' });
  await expect(desk.getByTestId('claim-delivery-record')).toContainText('Conflict');
  await reviewAgain(desk, 'Actual delivery record', 'delivery record', { 'Delivery mode in the record': 'Caesarean', 'Birth weight in the record': '2800 g' });
  await expect(desk.getByTestId('claim-delivery-record')).toContainText('Ready');

  await signOffAndDownload(doctor, desk, id);
});
