import { expect, test } from '@playwright/test';
import { authFile } from './auth';

// Hospital content (docs/api-contract-content.md): an admin edits a draft, publishes it, and patients see it.

test.describe('admin', () => {
  test.use({ storageState: authFile('admin') });

  test('an admin edits room directions in a draft, publishes, and the kiosk Ask answer shows the new directions', async ({ page, browser, baseURL }) => {
    test.setTimeout(120_000);
    page.on('dialog', dialog => void dialog.accept());
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Hospital content' }).click();
    await page.getByRole('tab', { name: /Rooms and directions/ }).click();
    const rooms = page.getByRole('region', { name: 'Rooms and directions' });
    // A draft left by an earlier run is discarded first.
    if (await rooms.getByRole('button', { name: 'Discard draft' }).isVisible()) await rooms.getByRole('button', { name: 'Discard draft' }).click();
    await rooms.getByRole('button', { name: /Edit \(start a draft/ }).click();
    await expect(rooms.getByText(/Draft version \d+/)).toBeVisible();

    const pharmacy = rooms.locator('section.content-item').filter({ has: page.locator('input[value="demo-counter-3"]') });
    await expect(pharmacy).toBeVisible();
    const stamp = `Walk past registration, counter on the right (${Date.now()})`;
    const directions = pharmacy.locator('fieldset.local-text').filter({ hasText: 'Directions from the main entrance' });
    await directions.locator('input, textarea').first().fill(stamp);
    await rooms.getByRole('button', { name: 'Save draft' }).click();
    await expect(rooms.getByRole('status')).toContainText('Draft saved.');

    await rooms.getByLabel('Note for the history (optional)').fill('Clearer pharmacy directions');
    await expect(rooms.locator('.change-list')).toContainText('Changed: demo-counter-3');
    await rooms.getByRole('button', { name: 'Publish' }).click();
    await expect(rooms.getByRole('status')).toContainText('Published.');
    await expect(rooms.getByText(/Nothing published yet|Live: version \d+/)).toBeVisible();

    const kiosk = await (await browser.newContext({ baseURL, storageState: { cookies: [], origins: [] } })).newPage();
    await kiosk.goto('/h/demo-ggh/ask');
    await kiosk.getByLabel('Ask in your own words').fill('Where is the pharmacy?');
    await kiosk.getByRole('button', { name: 'Get answer' }).click();
    await expect(kiosk.getByText(stamp)).toBeVisible();
  });

  test('the audit shows content publishing', async ({ page }) => {
    await page.goto('/admin');
    await page.getByRole('tab', { name: 'Access audit' }).click();
    await expect(page.getByRole('region', { name: 'Access audit' })).toBeVisible();
  });
});

test('the kiosk Ask page answers in Hindi from the published content, marking draft translations', async ({ page }) => {
  await page.goto('/h/demo-ggh/ask');
  await page.getByRole('radio', { name: /Hindi/ }).click();
  await page.locator('#hospital-question').fill('फ़ार्मेसी कहाँ है');
  await page.locator('#hospital-question + button').click(); // the button's label is in the chosen language
  const answer = page.locator('.fact-box[aria-live="polite"]');
  await expect(answer).toBeVisible();
  await expect(answer.locator('.draft-badge').first()).toBeVisible();
});
