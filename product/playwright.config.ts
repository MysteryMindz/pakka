import { defineConfig, devices } from '@playwright/test';

// PW_PORT lets two worktrees run journeys at once (backend 3100, frontend e.g. 3200).
// PW_FAKE_API=1 runs the screens against the in-browser fake API (NEXT_PUBLIC_FAKE_API) until the backend lands.
const port = Number(process.env.PW_PORT ?? 3100);

export default defineConfig({
  testDir: './tests/browser',
  timeout: 45_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: `http://localhost:${port}`,
    ...devices['Desktop Chrome'],
    channel: 'chrome'
  },
  webServer: {
    command: `npm run dev -- -p ${port}`,
    url: `http://localhost:${port}`,
    reuseExistingServer: false,
    timeout: 60_000,
    env: { NEXT_PUBLIC_FAKE_API: process.env.PW_FAKE_API === '1' ? '1' : '' }
  }
});
