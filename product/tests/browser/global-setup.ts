// Creates one test account per staff role (backend's create-user command; already-existing accounts are fine),
// signs each in through the real POST /api/auth/login, and saves the session cookie as a Playwright storageState.
// Accounts live in this worktree's local, git-ignored synthetic database. The password comes from PW_TEST_PASSWORD.
import { execFileSync } from 'node:child_process';
import { mkdirSync } from 'node:fs';
import { request, type FullConfig } from '@playwright/test';
import { authFile, staffTestRoles, testPassword, testUsername } from './auth';

export default async function globalSetup(config: FullConfig) {
  const baseURL = config.projects[0].use.baseURL!;
  mkdirSync('tests/browser/.auth', { recursive: true });
  for (const role of staffTestRoles) {
    try {
      // Run node directly (no shell), so the full name is one argument on every platform.
      execFileSync(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', 'scripts/create-user.mjs',
        '--username', testUsername(role), '--name', `Test ${role}`, '--role', role], {
        env: { ...process.env, PAKKA_NEW_PASSWORD: testPassword }, stdio: 'pipe',
      });
    } catch (error) {
      const output = String((error as { stderr?: Buffer }).stderr ?? '');
      if (!/exist|taken|already/i.test(output)) throw new Error(`create-user failed for ${role}: ${output}`);
    }
    const context = await request.newContext({ baseURL, extraHTTPHeaders: { Origin: baseURL } });
    const response = await context.post('/api/auth/login', { data: { username: testUsername(role), password: testPassword } });
    if (!response.ok()) throw new Error(`Test login failed for ${role}: ${response.status()} ${await response.text()}`);
    await context.storageState({ path: authFile(role) });
    await context.dispose();
  }
}
