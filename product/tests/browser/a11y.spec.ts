import AxeBuilder from '@axe-core/playwright';
import { expect, test, type Page } from './fixtures';
import { pageAs, signInAsPatient } from './auth';
import { registerByApi } from './registration-helpers';

// Automated accessibility checks (axe, WCAG 2 A and AA rules) on the main screens for every role.
// With reduced motion, so axe checks the settled page: a card caught half-way through its fade-in has too little contrast
// for that instant, which is not what anyone reads. The landing page honours reduced motion by showing everything at once.
test.use({ reducedMotion: 'reduce' });

async function expectAccessible(page: Page, label: string) {
  await page.waitForLoadState('load');
  await page.waitForTimeout(800); // let client data settle (live streams keep the network busy)
  const results = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']).analyze();
  const problems = results.violations.map(violation =>
    `${violation.id} (${violation.impact}): ${violation.help}\n    ${violation.nodes.slice(0, 3).map(node => node.target.join(' ')).join('\n    ')}`);
  expect(problems, `${label}: accessibility problems`).toEqual([]);
}

test('public screens pass automated accessibility checks', async ({ page }) => {
  test.setTimeout(120_000);
  for (const path of ['/', '/login', '/h/demo-ggh/register', '/h/demo-ggh/ask', '/board']) {
    await page.goto(path);
    await expectAccessible(page, path);
  }
});

test('patient screens pass automated accessibility checks', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const visit = await registerByApi(browser, baseURL!);
  const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
  await expectAccessible(patient, 'patient visit');
  await patient.goto(`/token/${visit.id}`);
  await expectAccessible(patient, 'token');
  await patient.goto('/patient');
  await expectAccessible(patient, 'my visits');
  await patient.goto('/account/password');
  await expectAccessible(patient, 'change password');
});

test('staff screens pass automated accessibility checks', async ({ browser, baseURL }) => {
  test.setTimeout(180_000);
  const visit = await registerByApi(browser, baseURL!);
  for (const [role, path] of [['doctor', '/doctor'], ['doctor', `/doctor/${visit.id}`], ['nurse', '/nurse'], ['nurse', `/nurse/visit/${visit.id}`],
    ['desk', '/nurse'], ['admin', '/admin']] as const) {
    const page = await pageAs(browser, role, baseURL!);
    await page.goto(path);
    await expectAccessible(page, `${role} ${path}`);
  }
});

test('the voice admission form and its staff panel pass automated accessibility checks', async ({ browser, baseURL }) => {
  test.setTimeout(120_000);
  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.goto('/forms/admission/SYN-IPD-003');
  await expect(nurse.getByTestId('voice-form')).toBeVisible({ timeout: 30_000 });
  await expectAccessible(nurse, 'admission form start');
  await nurse.getByRole('button', { name: /Start speaking/ }).click();
  await expectAccessible(nurse, 'admission form section');
  await nurse.goto('/nurse/visit/SYN-IPD-003');
  await expect(nurse.getByTestId('form-panel-admission')).toBeVisible({ timeout: 30_000 });
  await expectAccessible(nurse, 'nurse case with admission form panel');
});
