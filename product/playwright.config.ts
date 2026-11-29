import { defineConfig, devices } from '@playwright/test';

// PW_PORT lets two worktrees run journeys at once (backend 3100, frontend e.g. 3200).
const port = Number(process.env.PW_PORT ?? 3100);
const baseURL = `http://localhost:${port}`;

export default defineConfig({
  testDir: './tests/browser',
  timeout: 45_000,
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
    command: `npm run dev -- -p ${port}`,
    url: baseURL,
    reuseExistingServer: false,
    timeout: 60_000
  }
});
