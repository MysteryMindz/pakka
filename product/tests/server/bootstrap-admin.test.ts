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
