import { expect, test } from '@playwright/test';
import QRCode from 'qrcode';
import { pageAs } from './auth';

// The entrance QR poster (B13): an admin checks the address phones will reach, then prints the poster.

/** The QR image a given address must produce (same encoder and options as the page), to check what the code opens. */
async function qrImageFor(url: string): Promise<string> {
  const svg = await QRCode.toString(url, { type: 'svg', errorCorrectionLevel: 'M', margin: 2, color: { dark: '#000000', light: '#ffffff' } });
  return `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
}

test('an admin makes the entrance poster; its QR code opens registration on the patient’s own phone', async ({ browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  await admin.goto('/admin');
  await admin.getByRole('link', { name: 'Print the entrance QR poster' }).click();
  await expect(admin).toHaveURL(/\/admin\/poster$/);

  // Opened at localhost: the page warns that phones cannot reach it.
  const settings = admin.getByRole('region', { name: 'Poster address' });
  await expect(settings.getByRole('alert').first()).toContainText('Phones cannot open this address');

  const address = settings.getByLabel('Address patients’ phones open Pakka at');
  await address.fill('https://opd.example-hospital.in');
  const target = 'https://opd.example-hospital.in/h/demo-ggh/register?device=own';
  await expect(settings).toContainText(target);
  await expect(settings.getByRole('alert')).toHaveCount(0);

  const poster = admin.getByRole('article', { name: 'Poster preview' });
  const code = poster.getByRole('img', { name: `QR code that opens ${target}` });
  await expect(code).toHaveAttribute('src', await qrImageFor(target));
  for (const title of ['Register for your OPD visit on your phone', 'अपने फ़ोन पर OPD पंजीकरण करें', 'உங்கள் போனில் OPD பதிவு செய்யுங்கள்']) {
    await expect(poster.getByRole('heading', { name: title })).toBeVisible();
  }
  await expect(settings.getByRole('button', { name: 'Print poster' })).toBeEnabled();

  // An address that cannot go on a poster: no code, and nothing to print.
  await address.fill('ftp://opd.example-hospital.in');
  await expect(settings.getByRole('alert')).toContainText('must start with https://');
  await expect(poster.getByRole('img')).toHaveCount(0);
  await expect(settings.getByRole('button', { name: 'Print poster' })).toBeDisabled();
});

test('only an admin can open the poster page', async ({ browser, baseURL }) => {
  const desk = await pageAs(browser, 'desk', baseURL!);
  await desk.goto('/admin/poster');
  await expect(desk.getByText("You don't have access to this page.")).toBeVisible();
});

test('the address the poster encodes opens own-phone registration', async ({ page }) => {
  await page.goto('/h/demo-ggh/register?device=own');
  await expect(page.getByRole('heading', { name: 'Register by voice' })).toBeVisible();
});
