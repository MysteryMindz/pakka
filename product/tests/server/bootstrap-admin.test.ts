import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../src/server/auth-store';
import { bootstrapAdmin } from '../../src/server/bootstrap-admin';

const env = { PAKKA_BOOTSTRAP_ADMIN_USERNAME: 'admin', PAKKA_BOOTSTRAP_ADMIN_PASSWORD: 'first-sign-in-2026', PAKKA_BOOTSTRAP_ADMIN_NAME: 'Demo Admin' };
let store: AuthStore;
let logs: string[];

beforeEach(() => {
  store = new AuthStore(':memory:');
  logs = [];
  vi.spyOn(console, 'info').mockImplementation((...args) => { logs.push(args.join(' ')); });
  vi.spyOn(console, 'error').mockImplementation((...args) => { logs.push(args.join(' ')); });
});
afterEach(() => { vi.restoreAllMocks(); store.close(); });

describe('first admin from environment variables', () => {
  it('does nothing unless both variables are set', () => {
    expect(bootstrapAdmin({}, store)).toBe('not_configured');
    expect(bootstrapAdmin({ PAKKA_BOOTSTRAP_ADMIN_USERNAME: 'admin' }, store)).toBe('not_configured');
    expect(store.listUsers()).toHaveLength(0);
  });

  it('creates the first admin, who must change the password, and never logs the password', () => {
    expect(bootstrapAdmin(env, store)).toBe('created');
    const [admin] = store.listUsers();
    expect(admin).toMatchObject({ username: 'admin', name: 'Demo Admin', role: 'admin', mustChangePassword: true });
    expect(store.login('admin', env.PAKKA_BOOTSTRAP_ADMIN_PASSWORD, 'test').user.mustChangePassword).toBe(true);
    expect(logs.join('\n')).not.toContain(env.PAKKA_BOOTSTRAP_ADMIN_PASSWORD);
  });

  it('is ignored once any admin exists, so it cannot reset or take over an account', () => {
    store.createUser({ username: 'owner', name: 'Owner', role: 'admin', password: 'long-standing-key-2026', mustChangePassword: false });
    expect(bootstrapAdmin(env, store)).toBe('admin_exists');
    expect(store.listUsers().map(user => user.username)).toEqual(['owner']);
  });

  it('refuses a weak password without stopping the server or logging it', () => {
    expect(bootstrapAdmin({ ...env, PAKKA_BOOTSTRAP_ADMIN_PASSWORD: 'short' }, store)).toBe('refused');
    expect(store.listUsers()).toHaveLength(0);
    expect(logs.join('\n')).not.toContain('short"');
  });
});

describe('demo staff logins for a hosted synthetic demo', () => {
  const demo = { ...env, PAKKA_BOOTSTRAP_DEMO_STAFF: '1' };

  it('creates doctor, nurse and desk with the bootstrap password, once, and never logs it', async () => {
    const { bootstrapDemoStaff } = await import('../../src/server/bootstrap-admin');
    expect(bootstrapDemoStaff(demo, store)).toEqual(['doctor', 'nurse', 'desk']);
    expect(store.login('desk', env.PAKKA_BOOTSTRAP_ADMIN_PASSWORD, 'test').user).toMatchObject({ role: 'desk', mustChangePassword: false });
    expect(bootstrapDemoStaff(demo, store)).toEqual([]);
    expect(store.listUsers().map(user => user.role).sort()).toEqual(['desk', 'doctor', 'nurse']);
    expect(logs.join('\n')).not.toContain(env.PAKKA_BOOTSTRAP_ADMIN_PASSWORD);
  });

  it('does nothing unless switched on, without a password, or outside synthetic mode', async () => {
    const { bootstrapDemoStaff } = await import('../../src/server/bootstrap-admin');
    expect(bootstrapDemoStaff(env, store)).toEqual([]);
    expect(bootstrapDemoStaff({ PAKKA_BOOTSTRAP_DEMO_STAFF: '1' }, store)).toEqual([]);
    expect(bootstrapDemoStaff({ ...demo, PAKKA_DATA_MODE: 'real' }, store)).toEqual([]);
    expect(store.listUsers()).toHaveLength(0);
  });
});
