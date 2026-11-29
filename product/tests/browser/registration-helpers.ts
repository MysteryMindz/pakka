import { expect, type Browser, type Page } from '@playwright/test';
import { pageAs, signInAsPatient } from './auth';

/** Opens the kiosk registration page, accepting the consent text when the server asks for it (auth contract A7). */
export async function openRegister(page: Page) {
  await page.goto('/h/demo-ggh/register');
  const box = page.locator('#registration-words');
  const agree = page.getByRole('button', { name: /^I agree/ });
  // The first visit compiles the page and the turn API in the dev server, which can take well over 5 seconds.
  await expect(box.or(agree)).toBeVisible({ timeout: 30_000 });
  if (await agree.isVisible()) await agree.click();
  await expect(box).toBeVisible({ timeout: 30_000 });
}

export interface IssuedToken { encounterId: string; tokenPage: Page; receipt: boolean; }

/**
 * After "Yes, correct": the kiosk shows the receipt with the patient's ID and temporary password (A6). The patient
 * then signs in on their own device with exactly those details and opens their token page. (A server without
 * patient accounts instead redirects to sign in for the token page; then a nurse opens it.)
 */
export async function expectTokenIssued(page: Page, browser: Browser, baseURL: string): Promise<IssuedToken> {
  const receipt = page.locator('.token-number');
  await expect(receipt.or(page.getByLabel('Your ID'))).toBeVisible({ timeout: 20_000 });
  if (await receipt.isVisible()) {
    const slip = page.locator('.sign-in-slip'); // its label is in the patient's language
    await expect(slip).toContainText(/P-\d{7}/);
    const [username, password] = (await slip.locator('.slip-value').allTextContents()).map(text => text.trim());
    expect(password, 'a new patient gets a temporary password').toBeTruthy();
    const patient = await signInAsPatient(browser, baseURL, username, password);
    const encounterId = decodeURIComponent(new URL(patient.url()).pathname).match(/\/patient\/([\w-]+)/)?.[1];
    expect(encounterId).toBeTruthy();
    await patient.goto(`/token/${encounterId}`);
    return { encounterId: encounterId!, tokenPage: patient, receipt: true };
  }
  const next = new URL(page.url()).searchParams.get('next') ?? '';
  const encounterId = decodeURIComponent(next).match(/\/token\/(SYN-OPD-[\w-]+)/)?.[1];
  expect(encounterId, 'redirected to sign in for the new token page').toBeTruthy();
  const nurse = await pageAs(browser, 'nurse', baseURL);
  await nurse.goto(`/token/${encounterId}`);
  return { encounterId: encounterId!, tokenPage: nurse, receipt: false };
}

export interface Registered { id: string; username: string; password: string; }

/** Registers through the API as desk staff (desk-assisted: no kiosk limit). */
export async function registerByApi(browser: Browser, baseURL: string): Promise<Registered> {
  const request = (await pageAs(browser, 'desk', baseURL)).request;
  const consentResponse = await request.get('/api/consent?lang=en');
  const consent = consentResponse.ok() ? await consentResponse.json() as { version: string; language: string } : null;
  let response = await request.post('/api/registration/turn', { data: { language: 'en', exactText: '', actionId: crypto.randomUUID(),
    ...(consent ? { consent: { version: consent.version, language: consent.language, accepted: true } } : {}) } });
  expect(response.ok()).toBe(true);
  let turn = await response.json() as { sessionId: string; readback: unknown };
  for (const exactText of ['My name is Lakshmi Devi', '52', 'female', '98410 23456', 'Ganjam Odisha', 'fever', '4 days']) {
    response = await request.post('/api/registration/turn', { data: { sessionId: turn.sessionId, language: 'en', exactText, actionId: crypto.randomUUID() } });
    expect(response.ok()).toBe(true);
    turn = await response.json();
  }
  expect(turn.readback).toBeTruthy();
  response = await request.post('/api/registration', { data: { sessionId: turn.sessionId, actionId: crypto.randomUUID(), syntheticAcknowledged: true } });
  expect(response.status()).toBe(201);
  const receipt = await response.json() as { encounterId: string; patientAccount: { username: string; temporaryPassword: string } };
  expect(receipt.patientAccount.username).toMatch(/^P-\d{7}$/);
  return { id: receipt.encounterId, username: receipt.patientAccount.username, password: receipt.patientAccount.temporaryPassword };
}
