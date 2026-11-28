import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: './tests/browser',
  timeout: 45_000,
  retries: 0,
  workers: 1,
  use: {
    baseURL: 'http://localhost:3100',
    ...devices['Desktop Chrome'],
    channel: 'chrome'
  },
  webServer: {
    command: 'npm run dev -- -p 3100',
    url: 'http://localhost:3100',
    reuseExistingServer: false,
    timeout: 60_000
  }
});
