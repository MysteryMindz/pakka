import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { defineConfig, devices } from '@playwright/test';

// PW_PORT lets two worktrees run journeys at once (backend 3100, frontend e.g. 3200).
const port = Number(process.env.PW_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;
// Journeys use their own database file (test accounts and test visits never touch data/pakka.db).
// It lives in the git-ignored data/ folder, not test-results/, which Playwright empties at the start of a run.
export const testDbPath = resolve(__dirname, 'data', 'e2e', 'pakka-e2e.db');
mkdirSync(dirname(testDbPath), { recursive: true });
// Global setup's create-user runs in this process, so it reads the same file.
process.env.PAKKA_DB_PATH = testDbPath;

export default defineConfig({
  testDir: './tests/browser',
  // The dev server compiles each page and API route on first use, which can take 10+ s on a busy machine.
  timeout: 90_000,
  expect: { timeout: 15_000 },
  retries: 0,
  workers: 1,
  // Logins are enforced: global setup creates one test account per staff role and saves each session.
  globalSetup: './tests/browser/global-setup.ts',
  use: {
    baseURL,
    // Every write checks the Origin header (CSRF). Browsers send it; the API request fixture needs it set.
    extraHTTPHeaders: { Origin: baseURL },
    ...devices['Desktop Chrome'],
    channel: 'chrome'
  },
  webServer: {
    // CI builds the app first, so journeys run on the production server: nothing compiles on first use, which on a
    // small CI machine can outlast the waits. Locally the dev server is used (no build needed).
    command: process.env.CI ? `npm run start -- -p ${port}` : `npm run dev -- -p ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { PAKKA_DB_PATH: testDbPath }
  }
});
