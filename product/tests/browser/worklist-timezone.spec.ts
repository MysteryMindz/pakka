import { expect, test } from '@playwright/test';
import { authFile } from './auth';
import { registerByApi } from './registration-helpers';

test('doctor worklist uses the hospital day in browsers with different time zones', async ({ browser, baseURL }) => {
  test.setTimeout(90_000);
  const visit = await registerByApi(browser, baseURL!);

  for (const timezoneId of ['Pacific/Honolulu', 'Pacific/Kiritimati']) {
    const context = await browser.newContext({
      baseURL,
      storageState: authFile('doctor'),
      timezoneId,
      extraHTTPHeaders: { Origin: baseURL! }
    });
    try {
      const response = await context.request.get('/api/doctor/visits');
      expect(response.ok()).toBe(true);
      const { day } = await response.json() as { day: string };

      const page = await context.newPage();
      await page.goto('/doctor');
      await expect(page.getByRole('region', { name: 'Patients for the day' }).locator('input[type="date"]')).toHaveValue(day);
      await expect(page.locator(`table.worklist a[href="/doctor/${visit.id}"]`)).toBeVisible();
    } finally {
      await context.close();
    }
  }
});
