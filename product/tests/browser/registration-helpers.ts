import { expect, type Browser, type Page } from '@playwright/test';
import { pageAs } from './auth';

/** Opens the kiosk registration page, accepting the consent text when the server asks for it (auth contract A7). */
export async function openRegister(page: Page) {
  await page.goto('/h/demo-ggh/register');
  const box = page.locator('#registration-words');
  const agree = page.getByRole('button', { name: 'I agree' });
  // The first visit compiles the page and the turn API in the dev server, which can take well over 5 seconds.
  await expect(box.or(agree)).toBeVisible({ timeout: 30_000 });
  if (await agree.isVisible()) await agree.click();
  await expect(box).toBeVisible({ timeout: 30_000 });
}

export interface IssuedToken { encounterId: string; tokenPage: Page; receipt: boolean; }

/**
 * After "Yes, correct": the kiosk shows the receipt with the patient's ID and temporary password (A6), or, on a
 * server without patient accounts yet, goes to the token page, which needs a sign-in. Either way, returns the visit
 * id and a page (signed in as a nurse when needed) showing the token.
 */
export async function expectTokenIssued(page: Page, browser: Browser, baseURL: string): Promise<IssuedToken> {
  const receipt = page.locator('.token-number');
  await expect(receipt.or(page.getByLabel('Your ID'))).toBeVisible({ timeout: 20_000 });
  if (await receipt.isVisible()) {
    await expect(page.getByLabel('Your sign-in for Pakka')).toContainText(/P-\d{7}/);
    const tokenText = await receipt.textContent();
    return { encounterId: '', tokenPage: page, receipt: Boolean(tokenText) };
  }
  const next = new URL(page.url()).searchParams.get('next') ?? '';
  const encounterId = decodeURIComponent(next).match(/\/token\/(SYN-OPD-[\w-]+)/)?.[1];
  expect(encounterId, 'redirected to sign in for the new token page').toBeTruthy();
  const nurse = await pageAs(browser, 'nurse', baseURL);
  await nurse.goto(`/token/${encounterId}`);
  return { encounterId: encounterId!, tokenPage: nurse, receipt: false };
}
