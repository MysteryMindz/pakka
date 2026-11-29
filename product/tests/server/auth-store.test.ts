import { describe, expect, it } from 'vitest';
import {
  AuthError, AuthStore, LOCKOUT_MAX_FAILURES, LOCKOUT_MAX_FAILURES_PER_CLIENT, SESSION_ABSOLUTE_MS, SESSION_IDLE_MS,
  hashPassword, verifyPassword,
} from '../../src/server/auth-store';

const PASSWORD = 'correct horse battery';

function storeWithAdmin() {
  const store = new AuthStore(':memory:');
  const admin = store.createUser({ username: 'admin', name: 'Asha Admin', role: 'admin', password: PASSWORD, mustChangePassword: false });
  return { store, admin };
}

describe('passwords', () => {
  it('hashes with scrypt and a random salt, and verifies only the right password', () => {
    const hash = hashPassword(PASSWORD);
    expect(hash).toMatch(/^scrypt\$16384\$8\$1\$/);
    expect(hashPassword(PASSWORD)).not.toBe(hash);
    expect(verifyPassword(PASSWORD, hash)).toBe(true);
    expect(verifyPassword('wrong password!', hash)).toBe(false);
    expect(verifyPassword(PASSWORD, 'plain-text')).toBe(false);
  });

  it('enforces the password and username rules', () => {
    const store = new AuthStore(':memory:');
    expect(() => store.createUser({ username: 'dr', name: 'X', role: 'doctor', password: PASSWORD })).toThrow(/3 to 40/);
    expect(() => store.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: 'short' })).toThrow(/10 characters/);
    expect(() => store.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: 'dr.meera-123456' })).toThrow(/username/);
    expect(() => store.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'surgeon' as never, password: PASSWORD })).toThrow(/role/);
    store.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD });
    expect(() => store.createUser({ username: 'DR.MEERA', name: 'Copy', role: 'doctor', password: PASSWORD })).toThrow(/taken/);
    store.close();
  });
});

describe('login, sessions and lockout', () => {
  it('logs in with a new opaque token, case-insensitively, and records the login', () => {
    const { store } = storeWithAdmin();
    const { token, user } = store.login('ADMIN', PASSWORD, 'client-1');
    expect(token).toMatch(/^[A-Za-z0-9_-]{43}$/);
    expect(user).toMatchObject({ kind: 'staff', name: 'Asha Admin', role: 'admin', mustChangePassword: false });
    expect(store.session(token)).toEqual({ user });
    expect(store.queryAudit({}).events[0]).toMatchObject({ action: 'auth.login', result: 'allowed', role: 'admin' });
    store.close();
  });

  it('gives the same answer for a wrong password and an unknown user', () => {
    const { store } = storeWithAdmin();
    const message = (username: string) => { try { store.login(username, 'not the password', 'client-0'); } catch (error) { return (error as AuthError).message; } return null; };
    expect(message('nobody')).toBe('Wrong username or password.');
    expect(message('admin')).toBe('Wrong username or password.');
    store.close();
  });

  it('locks a username after 5 failures from any devices, even for the right password, until the window passes', () => {
    const { store } = storeWithAdmin();
    const now = Date.now();
    const fail = (client: string) => { try { store.login('admin', 'not the password', client, now); } catch (error) { return error as AuthError; } return null; };
    for (let i = 0; i < LOCKOUT_MAX_FAILURES; i++) expect(fail(`device-${i}`)?.status).toBe(401);
    const locked = fail('device-new');
    expect(locked).toMatchObject({ status: 429, reason: 'locked' });
    expect(locked?.retryAfterSeconds).toBeGreaterThan(0);
    expect(() => store.login('admin', PASSWORD, 'device-new', now)).toThrow(/Too many/);
    expect(store.login('admin', PASSWORD, 'device-new', now + 16 * 60 * 1000).user.role).toBe('admin');
    store.close();
  });

  it('locks a device only after 30 failures across different usernames (hospital PCs share an address)', () => {
    const { store } = storeWithAdmin();
    const now = Date.now();
    for (let i = 0; i < LOCKOUT_MAX_FAILURES_PER_CLIENT; i++) expect(() => store.login(`guess-${i}`, 'not the password', 'device-x', now)).toThrow(/Wrong/);
    expect(() => store.login('admin', PASSWORD, 'device-x', now)).toThrow(/Too many/);
    expect(store.login('admin', PASSWORD, 'device-y', now).user.role).toBe('admin');
    store.close();
  }, 30_000); // 30 deliberately slow (scrypt) password checks

  it('expires sessions after 30 idle minutes or 8 hours, and on logout', () => {
    const { store } = storeWithAdmin();
    const start = Date.now();
    const idle = store.login('admin', PASSWORD, 'c', start).token;
    expect(store.session(idle, start + SESSION_IDLE_MS + 1)).toEqual({ reason: 'expired' });
    const busy = store.login('admin', PASSWORD, 'c', start).token;
    let now = start;
    while (now < start + SESSION_ABSOLUTE_MS - 20 * 60 * 1000) { now += 20 * 60 * 1000; expect('user' in store.session(busy, now)).toBe(true); }
    expect(store.session(busy, start + SESSION_ABSOLUTE_MS)).toEqual({ reason: 'expired' });
    const out = store.login('admin', PASSWORD, 'c').token;
    store.logout(out);
    expect(store.session(out)).toEqual({ reason: 'missing' });
    expect(store.session('made-up-token')).toEqual({ reason: 'missing' });
    store.close();
  });
});

describe('account management', () => {
  it('forces a password change for admin-created accounts and resets end sessions', () => {
    const { store } = storeWithAdmin();
    const doctor = store.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD });
    expect(doctor.mustChangePassword).toBe(true);
    const { token } = store.login('dr.meera', PASSWORD, 'c');
    expect(() => store.changePassword(doctor.id, 'wrong current!!', 'a brand new secret')).toThrow(/current password/);
    expect(() => store.changePassword(doctor.id, PASSWORD, PASSWORD)).toThrow(/different/);
    store.changePassword(doctor.id, PASSWORD, 'a brand new secret');
    expect(store.getUser(doctor.id)?.mustChangePassword).toBe(false);
    store.resetPassword(doctor.id, 'temporary pass 1');
    expect(store.session(token)).toEqual({ reason: 'missing' });
    expect(store.getUser(doctor.id)?.mustChangePassword).toBe(true);
    store.close();
  });

  it('never lets the last active admin be disabled or demoted; disabling ends sessions', () => {
    const { store, admin } = storeWithAdmin();
    expect(() => store.updateUser(admin.id, { disabled: true })).toThrow(/last active admin/);
    expect(() => store.updateUser(admin.id, { role: 'doctor' })).toThrow(/last active admin/);
    const second = store.createUser({ username: 'admin2', name: 'Second Admin', role: 'admin', password: PASSWORD, mustChangePassword: false });
    const { token } = store.login('admin2', PASSWORD, 'c');
    store.updateUser(second.id, { disabled: true });
    expect(store.session(token)).toEqual({ reason: 'missing' });
    expect(() => store.login('admin2', PASSWORD, 'c')).toThrow(/Wrong username/);
    store.close();
  });

  it('keeps the audit append-only at the database level and pages it newest first', () => {
    const { store } = storeWithAdmin();
    for (let i = 0; i < 3; i++) store.audit({ user: null, visitId: 'SYN-OPD-1', action: `read.${i}`, result: 'allowed' });
    const db = (store as unknown as { db: { exec: (sql: string) => void } }).db;
    expect(() => db.exec("UPDATE access_audit SET action = 'edited'")).toThrow(/append-only/);
    expect(() => db.exec('DELETE FROM access_audit')).toThrow(/append-only/);
    const first = store.queryAudit({ visitId: 'SYN-OPD-1', limit: 2 });
    expect(first.events.map(event => event.action)).toEqual(['read.2', 'read.1']);
    const second = store.queryAudit({ visitId: 'SYN-OPD-1', limit: 2, cursor: Number(first.next) });
    expect(second).toMatchObject({ events: [{ action: 'read.0' }], next: null });
    store.close();
  });
});
