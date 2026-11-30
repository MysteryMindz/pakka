import test from 'node:test';
import assert from 'node:assert/strict';
import { demoSettings } from '../product/scripts/seed-demo.mjs';

test('demo bootstrap refuses real mode before touching storage', () => {
  assert.throws(() => demoSettings({ PAKKA_DATA_MODE: 'real', PAKKA_DEMO_PASSWORD: 'synthetic-test-pass' }), /only in synthetic/);
});
test('demo bootstrap requires an explicit password and loopback origin', () => {
  assert.throws(() => demoSettings({}), /at least 14/);
  assert.throws(() => demoSettings({ PAKKA_DEMO_PASSWORD: 'synthetic-test-pass', PAKKA_SEED_ORIGIN: 'https://example.com' }), /local HTTP/);
});
test('hosted demo settings use the assigned port and dedicated database', () => {
  const settings = demoSettings({ PAKKA_DEMO_PASSWORD: 'synthetic-test-pass', PORT: '4000', PAKKA_DB_PATH: 'demo.db' });
  assert.equal(settings.origin, 'http://127.0.0.1:4000');
  assert.equal(settings.db, 'demo.db');
});
