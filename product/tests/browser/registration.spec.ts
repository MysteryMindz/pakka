import { expect, test, type Page } from './fixtures';
import { authFile, pageAs } from './auth';
import { expectTokenIssued, openRegister } from './registration-helpers';

// Registration on POST /api/registration/turn. The assertions use the form rows, roles and pack UI text,
// not question wording, so they hold whatever the exact server wording is.

// Desk-assisted registration (desk signed in): no kiosk rate limit, and the consent records the desk user.
test.use({ storageState: authFile('desk') });

const row = (page: Page, field: string) => page.locator(`[data-field="${field}"]`);

/** Types one answer, sends it, and waits until the turn has come back. */
async function answer(page: Page, text: string, send = 'Send') {
  await page.locator('#registration-words').fill(text);
  await page.getByRole('button', { name: send, exact: true }).click();
  await page.waitForFunction(() => {
    const box = document.querySelector<HTMLTextAreaElement>('#registration-words');
    return !document.querySelector('[aria-busy="true"]') && (!box || box.value === '' || Boolean(document.querySelector('.turn-error')));
  });
}

// Keyless server rules fill only the asked field (contract change log); several fields per sentence need
// an AI key on the server (run with PW_AI=1 when ANTHROPIC_API_KEY is set).
test('one sentence fills several fields (AI extractor)', async ({ page }) => {
  test.skip(!process.env.PW_AI, 'needs an AI key on the server (PW_AI=1)');
  await openRegister(page);
  await answer(page, 'My name is Ramesh Nayak, I am 45, fever for 3 days');
  for (const field of ['name', 'age', 'problem', 'duration']) await expect(row(page, field)).toHaveClass(/fresh/);
  await expect(row(page, 'name')).toContainText('Ramesh Nayak');
  await expect(row(page, 'sex')).toContainText('Still needed');
});

test('answers one by one; a correction changes one field; the read-back issues a token', async ({ page, browser, baseURL }) => {
  await openRegister(page);
  for (const words of ['My name is Ramesh Nayak', '45', 'male', '98410 23456', 'Ganjam Odisha', 'fever', '3 days']) await answer(page, words);
  await expect(page.getByRole('heading', { name: 'Is this correct?' })).toBeVisible();
  await expect(page.getByText(/Ramesh Nayak, age 45/)).toBeVisible();

  await page.getByRole('button', { name: 'Change something' }).click();
  await page.getByRole('button', { name: 'Age', exact: true }).click();
  await answer(page, '46');
  await expect(page.getByText(/Ramesh Nayak, age 46/)).toBeVisible();
  await expect(row(page, 'age')).toHaveClass(/fresh/);
  await expect(row(page, 'name')).not.toHaveClass(/fresh/);
  await expect(row(page, 'name')).toContainText('Ramesh Nayak');

  await page.getByRole('button', { name: 'Yes, correct' }).click();
  const issued = await expectTokenIssued(page, browser, baseURL!);
  await expect(issued.tokenPage.getByText('General Medicine · Demo Room 14')).toBeVisible();
});

test('a patient registers fully in Hindi by typing', async ({ page, browser, baseURL }) => {
  await openRegister(page);
  await page.getByRole('radio', { name: /Hindi/ }).click();
  await expect(page.getByRole('button', { name: 'भेजें', exact: true })).toBeVisible();
  await expect(page.getByRole('radio', { name: /Hindi/ })).not.toContainText('अनुवाद की समीक्षा बाकी है');
  for (const words of ['मेरा नाम रमेश नायक है', '45', 'पुरुष', '98410 23456', 'गंजाम ओडिशा', 'बुखार', '3 दिन']) await answer(page, words, 'भेजें');
  await expect(page.getByRole('heading', { name: 'क्या यह सही है?' })).toBeVisible();
  await expect(row(page, 'name')).toContainText('रमेश नायक');
  await page.getByRole('button', { name: 'हाँ, सही है' }).click();
  await expectTokenIssued(page, browser, baseURL!);
});

test('a patient registers fully in Tamil by typing', async ({ page, browser, baseURL }) => {
  await openRegister(page);
  await page.getByRole('radio', { name: /Tamil/ }).click();
  await expect(page.getByRole('button', { name: 'அனுப்பு', exact: true })).toBeVisible();
  for (const words of ['என் பெயர் முருகன்', '38', 'ஆண்', '94440 12345', 'மதுரை தமிழ்நாடு', 'காய்ச்சல்', '2 நாட்கள்']) await answer(page, words, 'அனுப்பு');
  await expect(page.getByRole('heading', { name: 'இது சரியா?' })).toBeVisible();
  await expect(row(page, 'name')).toContainText('முருகன்');
  await page.getByRole('button', { name: 'ஆம், சரி' }).click();
  await expectTokenIssued(page, browser, baseURL!);
});

test('switching language mid-way keeps every filled field', async ({ page }) => {
  await openRegister(page);
  await answer(page, 'My name is Ramesh Nayak');
  await expect(row(page, 'name')).toContainText('Ramesh Nayak');

  // A Hindi sentence of 3+ words switches the session language and still fills the age.
  await answer(page, 'मेरी उम्र 45 साल है', 'Send');
  await expect(page.getByRole('radio', { name: /Hindi/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.toast')).toContainText('हिन्दी');
  await expect(row(page, 'age')).toContainText('45');
  await expect(row(page, 'name')).toContainText('Ramesh Nayak');

  // Picking Tamil on screen re-asks the same question in Tamil and keeps the fields.
  await page.getByRole('radio', { name: /Tamil/ }).click();
  await expect(page.getByRole('button', { name: 'அனுப்பு', exact: true })).toBeVisible();
  await expect(row(page, 'name')).toContainText('Ramesh Nayak');
  await expect(row(page, 'age')).toContainText('45');

  // A short "ok" never switches.
  await answer(page, 'ok', 'அனுப்பு');
  await expect(page.getByRole('radio', { name: /Tamil/ })).toHaveAttribute('aria-checked', 'true');
});

test('an explicit request switches language without filling anything', async ({ page }) => {
  await openRegister(page);
  await answer(page, 'Hindi mein bolo');
  await expect(page.getByRole('radio', { name: /Hindi/ })).toHaveAttribute('aria-checked', 'true');
  await expect(page.locator('.form-row.filled')).toHaveCount(0);
});

test('an impossible answer shows an error and keeps the same question', async ({ page }) => {
  await openRegister(page);
  await answer(page, 'Ramesh Nayak');
  await answer(page, '200');
  await expect(page.locator('.turn-error')).toBeVisible();
  await expect(row(page, 'age')).toContainText('Still needed');
});

test('danger words show the emergency screen, alert the nurse, and the problem can be corrected', async ({ page, browser, baseURL }) => {
  const admin = await pageAs(browser, 'admin', baseURL!);
  expect((await admin.request.post('/api/demo/reset-registrations')).ok()).toBe(true);
  await openRegister(page);
  await answer(page, 'I have chest pain');
  const emergency = page.getByRole('alert').filter({ hasText: 'Emergency help' });
  await expect(emergency).toBeVisible();
  await expect(emergency).toContainText(/seek emergency staff now/i);
  await expect(page.getByRole('button', { name: 'Yes, correct' })).toHaveCount(0);
  await expect(page.locator('#registration-words')).toHaveCount(0);

  const nurse = await pageAs(browser, 'nurse', baseURL!);
  await nurse.goto('/nurse');
  await expect(nurse.getByText('I have chest pain')).toBeVisible();

  await page.getByRole('button', { name: /Change something: Problem/ }).click();
  await answer(page, 'Fever');
  await expect(emergency).toHaveCount(0);
  await expect(row(page, 'problem')).toContainText('Fever');
});

test('recognised speech is shown for review before it is sent', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: class {
      lang = '';
      interimResults = false;
      onresult: ((event: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: (() => void) | null = null;
      start() { this.onresult?.({ results: [[{ transcript: 'My name is Ramesh Nayak' }]] }); }
    } });
  });
  await openRegister(page);
  await page.getByRole('button', { name: /Speak/ }).click();
  await expect(page.locator('#registration-words')).toHaveValue('My name is Ramesh Nayak');
  await expect(page.getByText('Check the words before sending.')).toBeVisible();
  await expect(row(page, 'name')).toContainText('Still needed');
  await page.getByRole('button', { name: 'Send', exact: true }).click();
  await expect(row(page, 'name')).toContainText('Ramesh Nayak');
  await row(page, 'name').locator('.form-row-button').click();
  await expect(page.getByText('From your words: “My name is Ramesh Nayak”')).toBeVisible();
});

test('with no recogniser the mic says so and typing stays available', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: undefined });
    Object.defineProperty(window, 'webkitSpeechRecognition', { configurable: true, value: undefined });
  });
  await openRegister(page);
  await page.getByRole('button', { name: /Speak/ }).click();
  await expect(page.getByText('Microphone is unavailable. Please type.')).toBeVisible();
  await expect(page.locator('#registration-words')).toBeFocused();
});

test('hospital voice questions show only source-bounded demo answers', async ({ page }) => {
  await page.goto('/h/demo-ggh/ask');
  await page.getByLabel('Ask in your own words').fill('Where is the pharmacy?');
  await page.getByRole('button', { name: 'Get answer' }).click();
  await expect(page.getByText(/Demo Counter 3 on the ground floor/)).toBeVisible();
  await expect(page.getByText(/Source: pharmacy · version \d+/)).toBeVisible();
  await page.getByLabel('Ask in your own words').fill('Can I take extra tablets?');
  await page.getByRole('button', { name: 'Get answer' }).click();
  await expect(page.getByText(/I do not have that information/)).toBeVisible();
});

test('hospital question speech is reviewable before an answer is returned', async ({ page }) => {
  await page.addInitScript(() => {
    Object.defineProperty(window, 'SpeechRecognition', { configurable: true, value: class {
      lang = '';
      interimResults = false;
      onresult: ((event: { results: { transcript: string }[][] }) => void) | null = null;
      onerror: (() => void) | null = null;
      start() { this.onresult?.({ results: [[{ transcript: 'Where is the lab?' }]] }); }
    } });
  });
  await page.goto('/h/demo-ggh/ask');
  await page.getByRole('button', { name: 'Speak', exact: true }).click();
  await expect(page.getByLabel('Ask in your own words')).toHaveValue('Where is the lab?');
  await expect(page.getByText(/Demo Room 104/)).toHaveCount(0);
  await page.getByRole('button', { name: 'Get answer' }).click();
  await expect(page.getByText(/Demo Room 104/).first()).toBeVisible();
});
