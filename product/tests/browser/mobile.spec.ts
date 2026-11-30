import { expect, test, type Page } from '@playwright/test';
import { authFile, pageAs, signInAsPatient } from './auth';
import { registerByApi } from './registration-helpers';

// Phone-sized checks: no sideways scrolling, and buttons big enough to tap.
const phone = { viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true };

async function expectPhoneFriendly(page: Page, label: string) {
  // Not 'networkidle': live-update streams (EventSource) stay open, so the network is never idle.
  await page.waitForLoadState('load');
  await page.waitForTimeout(800);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow, `${label}: page wider than the screen by ${overflow}px`).toBeLessThanOrEqual(1);
  const small = await page.evaluate(() => [...document.querySelectorAll('button')]
    .filter(button => { const box = button.getBoundingClientRect(); return box.width > 0 && box.height > 0 && getComputedStyle(button).visibility !== 'hidden'; })
    .filter(button => button.getBoundingClientRect().height < 40)
    .map(button => `"${(button.textContent ?? '').trim().slice(0, 30)}" ${Math.round(button.getBoundingClientRect().height)}px`));
  expect(small, `${label}: buttons under 40px tall`).toEqual([]);
}

test.describe('on a phone', () => {
  test.use(phone);

  test('the public pages fit a phone screen', async ({ page }) => {
    for (const path of ['/', '/login', '/h/demo-ggh/register', '/h/demo-ggh/ask', '/board', '/phone']) {
      await page.goto(path);
      await expectPhoneFriendly(page, path);
    }
  });

  test('the patient visit page fits a phone screen', async ({ browser, baseURL }) => {
    test.setTimeout(90_000);
    const visit = await registerByApi(browser, baseURL!);
    const patient = await signInAsPatient(browser, baseURL!, visit.username, visit.password);
    await patient.setViewportSize(phone.viewport);
    await expect(patient.locator('header.staff-header')).toBeVisible();
    await expectPhoneFriendly(patient, 'patient visit');
    await patient.goto(`/token/${visit.id}`);
    await expectPhoneFriendly(patient, 'token');
  });

  test('staff pages fit a phone screen', async ({ browser, baseURL }) => {
    test.setTimeout(90_000);
    const visit = await registerByApi(browser, baseURL!);
    for (const [role, path] of [['doctor', '/doctor'], ['doctor', `/doctor/${visit.id}`], ['nurse', '/nurse'], ['admin', '/admin']] as const) {
      const page = await pageAs(browser, role, baseURL!);
      await page.setViewportSize(phone.viewport);
      await page.goto(path);
      await expect(page.locator('header.staff-header')).toBeVisible();
      await expectPhoneFriendly(page, `${role} ${path}`);
    }
  });
});

test('the home page offers every route, and a signed-in person can continue to their own screen', async ({ page, browser, baseURL }) => {
  await page.goto('/');
  const start = page.getByRole('region', { name: 'Start' });
  for (const name of ['Register for today', 'See my visit', 'Ask the hospital', 'Token board', 'Try a phone call']) await expect(start.getByRole('link', { name: new RegExp(name) })).toBeVisible();
  await expect(page.getByRole('link', { name: 'Staff sign-in' })).toBeVisible();
  await expect(page.getByText(/Synthetic demonstration/)).toBeVisible();

  const doctor = await pageAs(browser, 'doctor', baseURL!);
  await doctor.goto('/');
  await doctor.getByRole('link', { name: /Continue to My patients/ }).click();
  await expect(doctor).toHaveURL(/\/doctor$/);
});

test.describe('keyboard', () => {
  test.use({ storageState: authFile('nurse') });
  test('a skip link jumps past the header', async ({ page }) => {
    await page.goto('/nurse');
    await page.keyboard.press('Tab');
    await expect(page.getByRole('link', { name: 'Skip to content' })).toBeFocused();
  });
});
