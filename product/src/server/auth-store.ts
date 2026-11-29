// Staff accounts, sessions, login lockout and the append-only access audit (docs/api-contract-auth.md).
// Self-contained (node: imports only, no TypeScript-only runtime syntax) so the one-time server command
// `npm run create-user` can import it directly with Node's built-in type stripping.
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';

export const staffRoles = ['doctor', 'nurse', 'desk', 'admin'] as const;
export type StaffRole = typeof staffRoles[number];

export interface StaffUser {
  id: string;
  username: string;
  name: string;
  role: StaffRole;
  disabled: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}
export interface SessionUser {
  kind: 'staff';
  id: string;
  name: string;
  role: StaffRole;
  mustChangePassword: boolean;
}
export interface AuditEvent {
  id: number;
  at: string;
  userId: string | null;
  userName: string | null;
  role: string | null;
  visitId: string | null;
  action: string;
  result: 'allowed' | 'denied';
}

export const SESSION_ABSOLUTE_MS = 8 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 30 * 60 * 1000;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOCKOUT_MAX_FAILURES = 5;
export const MIN_PASSWORD_LENGTH = 10;

export class AuthError extends Error {
  status: number;
  reason: string | undefined;
  retryAfterSeconds: number | undefined;
  constructor(status: number, message: string, reason?: string, retryAfterSeconds?: number) {
    super(message);
    this.name = 'AuthError';
    this.status = status;
    this.reason = reason;
    this.retryAfterSeconds = retryAfterSeconds;
  }
}

// ---- Passwords --------------------------------------------------------------------------------

const SCRYPT = { N: 16384, r: 8, p: 1, keyLength: 64 };

export function hashPassword(password: string): string {
  const salt = randomBytes(16);
  const hash = scryptSync(password, salt, SCRYPT.keyLength, { N: SCRYPT.N, r: SCRYPT.r, p: SCRYPT.p, maxmem: 64 * 1024 * 1024 });
  return `scrypt$${SCRYPT.N}$${SCRYPT.r}$${SCRYPT.p}$${salt.toString('base64')}$${hash.toString('base64')}`;
}

export function verifyPassword(password: string, stored: string): boolean {
  const parts = stored.split('$');
  if (parts.length !== 6 || parts[0] !== 'scrypt') return false;
  const [, n, r, p, saltText, hashText] = parts;
  const expected = Buffer.from(hashText, 'base64');
  const actual = scryptSync(password, Buffer.from(saltText, 'base64'), expected.length,
    { N: Number(n), r: Number(r), p: Number(p), maxmem: 64 * 1024 * 1024 });
  return actual.length === expected.length && timingSafeEqual(actual, expected);
}

/** Used when the username is unknown, so a failed login takes the same time either way. */
const DUMMY_HASH = hashPassword(randomBytes(24).toString('base64'));

export function checkNewPassword(password: string, username: string): void {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD_LENGTH) {
    throw new AuthError(422, `The password must be at least ${MIN_PASSWORD_LENGTH} characters.`);
  }
  if (password.length > 200) throw new AuthError(422, 'The password must be at most 200 characters.');
  if (password.toLowerCase().includes(username.toLowerCase())) throw new AuthError(422, 'The password must not contain the username.');
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

// ---- Store ------------------------------------------------------------------------------------

type UserRow = { id: string; username: string; name: string; role: StaffRole; password_hash: string;
  must_change: number; disabled: number; last_login_at: string | null };

function toUser(row: UserRow): StaffUser {
  return { id: row.id, username: row.username, name: row.name, role: row.role, disabled: row.disabled === 1,
    mustChangePassword: row.must_change === 1, lastLoginAt: row.last_login_at };
}

export class AuthStore {
  private readonly db: DatabaseSync;

  constructor(path = resolve(process.cwd(), 'data', 'pakka.db')) {
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS staff_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('doctor', 'nurse', 'desk', 'admin')),
        password_hash TEXT NOT NULL,
        must_change INTEGER NOT NULL,
        disabled INTEGER NOT NULL DEFAULT 0,
        created_at TEXT NOT NULL,
        last_login_at TEXT
      );
      CREATE TABLE IF NOT EXISTS staff_sessions (
        token_hash TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES staff_users(id),
        created_at INTEGER NOT NULL,
        last_seen_at INTEGER NOT NULL,
        expires_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS login_failures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        key TEXT NOT NULL,
        at INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS login_failures_key ON login_failures (key, at);
      CREATE TABLE IF NOT EXISTS access_audit (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        at TEXT NOT NULL,
        user_id TEXT,
        user_name TEXT,
        role TEXT,
        visit_id TEXT,
        action TEXT NOT NULL,
        result TEXT NOT NULL CHECK (result IN ('allowed', 'denied'))
      );
      CREATE TRIGGER IF NOT EXISTS access_audit_no_update BEFORE UPDATE ON access_audit
        BEGIN SELECT RAISE(ABORT, 'The access audit is append-only'); END;
      CREATE TRIGGER IF NOT EXISTS access_audit_no_delete BEFORE DELETE ON access_audit
        BEGIN SELECT RAISE(ABORT, 'The access audit is append-only'); END;
    `);
  }

  close(): void { this.db.close(); }

  // ---- Users ----

  private userRow(id: string): UserRow | undefined {
    return this.db.prepare('SELECT * FROM staff_users WHERE id = ?').get(id) as UserRow | undefined;
  }

  getUser(id: string): StaffUser | null {
    const row = this.userRow(id);
    return row ? toUser(row) : null;
  }

  listUsers(): StaffUser[] {
    return (this.db.prepare('SELECT * FROM staff_users ORDER BY username').all() as UserRow[]).map(toUser);
  }

  countActiveAdmins(): number {
    return (this.db.prepare("SELECT COUNT(*) AS n FROM staff_users WHERE role = 'admin' AND disabled = 0").get() as { n: number }).n;
  }

  createUser(input: { username: string; name: string; role: StaffRole; password: string; mustChangePassword?: boolean }): StaffUser {
    const username = input.username.trim();
    const name = input.name.trim();
    if (!/^[A-Za-z0-9._-]{3,40}$/.test(username)) throw new AuthError(422, 'Usernames are 3 to 40 letters, digits, dots, dashes or underscores.');
    if (!name || name.length > 80) throw new AuthError(422, 'A name of up to 80 characters is required.');
    if (!(staffRoles as readonly string[]).includes(input.role)) throw new AuthError(422, 'Unknown role.');
    checkNewPassword(input.password, username);
    if (this.db.prepare('SELECT 1 FROM staff_users WHERE username = ?').get(username)) throw new AuthError(409, 'That username is taken.');
    const id = `u_${randomUUID()}`;
    this.db.prepare(`INSERT INTO staff_users (id, username, name, role, password_hash, must_change, disabled, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)`).run(id, username, name, input.role, hashPassword(input.password),
      input.mustChangePassword === false ? 0 : 1, new Date().toISOString());
    return this.getUser(id)!;
  }

  updateUser(id: string, patch: { role?: StaffRole; disabled?: boolean; name?: string }): StaffUser {
    const row = this.userRow(id);
    if (!row) throw new AuthError(404, 'User not found.');
    const role = patch.role ?? row.role;
    const disabled = patch.disabled ?? row.disabled === 1;
    const name = patch.name?.trim() ?? row.name;
    if (!(staffRoles as readonly string[]).includes(role)) throw new AuthError(422, 'Unknown role.');
    if (!name || name.length > 80) throw new AuthError(422, 'A name of up to 80 characters is required.');
    const losesAdmin = row.role === 'admin' && row.disabled === 0 && (role !== 'admin' || disabled);
    if (losesAdmin && this.countActiveAdmins() <= 1) throw new AuthError(422, 'The last active admin cannot be disabled or demoted.');
    this.db.prepare('UPDATE staff_users SET role = ?, disabled = ?, name = ? WHERE id = ?').run(role, disabled ? 1 : 0, name, id);
    // A disabled user, or one whose role changed, must sign in again.
    if (disabled || role !== row.role) this.endSessionsFor(id);
    return this.getUser(id)!;
  }

  /** Admin reset: a new initial password that must be changed at next login. */
  resetPassword(id: string, initialPassword: string): void {
    const row = this.userRow(id);
    if (!row) throw new AuthError(404, 'User not found.');
    checkNewPassword(initialPassword, row.username);
    this.db.prepare('UPDATE staff_users SET password_hash = ?, must_change = 1 WHERE id = ?').run(hashPassword(initialPassword), id);
    this.endSessionsFor(id);
  }

  changePassword(id: string, currentPassword: string, newPassword: string): void {
    const row = this.userRow(id);
    if (!row || row.disabled) throw new AuthError(401, 'Please log in again.', 'missing');
    if (!verifyPassword(currentPassword, row.password_hash)) throw new AuthError(401, 'The current password is wrong.');
    checkNewPassword(newPassword, row.username);
    if (verifyPassword(newPassword, row.password_hash)) throw new AuthError(422, 'Choose a password different from the current one.');
    this.db.prepare('UPDATE staff_users SET password_hash = ?, must_change = 0 WHERE id = ?').run(hashPassword(newPassword), id);
  }

  // ---- Login and sessions ----

  private recentFailures(key: string, now: number): number[] {
    return (this.db.prepare('SELECT at FROM login_failures WHERE key = ? AND at > ? ORDER BY at')
      .all(key, now - LOCKOUT_WINDOW_MS) as { at: number }[]).map(row => row.at);
  }

  private lockedFor(keys: string[], now: number): number | null {
    let wait: number | null = null;
    for (const key of keys) {
      const failures = this.recentFailures(key, now);
      if (failures.length >= LOCKOUT_MAX_FAILURES) {
        const until = failures[failures.length - LOCKOUT_MAX_FAILURES] + LOCKOUT_WINDOW_MS;
        wait = Math.max(wait ?? 0, Math.ceil((until - now) / 1000));
      }
    }
    return wait;
  }

  /** Returns a new session token (only ever given to the cookie) and the user. */
  login(username: string, password: string, clientKey: string, now = Date.now()): { token: string; user: SessionUser } {
    const userKey = `user:${username.trim().toLowerCase()}`;
    const clientKeyName = `client:${clientKey}`;
    const wait = this.lockedFor([userKey, clientKeyName], now);
    if (wait !== null) throw new AuthError(429, 'Too many failed attempts. Try again later.', 'locked', wait);
    const row = this.db.prepare('SELECT * FROM staff_users WHERE username = ?').get(username.trim()) as UserRow | undefined;
    const ok = verifyPassword(password, row?.password_hash ?? DUMMY_HASH) && row !== undefined && row.disabled === 0;
    if (!ok || !row) {
      const insert = this.db.prepare('INSERT INTO login_failures (key, at) VALUES (?, ?)');
      insert.run(userKey, now);
      insert.run(clientKeyName, now);
      this.audit({ user: null, visitId: null, action: 'auth.login_failed', result: 'denied' });
      throw new AuthError(401, 'Wrong username or password.');
    }
    this.db.prepare('DELETE FROM login_failures WHERE key = ?').run(userKey);
    const token = randomBytes(32).toString('base64url');
    this.db.prepare('INSERT INTO staff_sessions (token_hash, user_id, created_at, last_seen_at, expires_at) VALUES (?, ?, ?, ?, ?)')
      .run(sha256(token), row.id, now, now, now + SESSION_ABSOLUTE_MS);
    this.db.prepare('UPDATE staff_users SET last_login_at = ? WHERE id = ?').run(new Date(now).toISOString(), row.id);
    const user: SessionUser = { kind: 'staff', id: row.id, name: row.name, role: row.role, mustChangePassword: row.must_change === 1 };
    this.audit({ user, visitId: null, action: 'auth.login', result: 'allowed' });
    return { token, user };
  }

  /** The user for a session token, or why there is none. Refreshes the idle timer. */
  session(token: string | null | undefined, now = Date.now()): { user: SessionUser } | { reason: 'missing' | 'expired' } {
    if (!token || token.length > 200) return { reason: 'missing' };
    const tokenHash = sha256(token);
    const row = this.db.prepare(`SELECT s.created_at, s.last_seen_at, s.expires_at, u.* FROM staff_sessions s
      JOIN staff_users u ON u.id = s.user_id WHERE s.token_hash = ?`).get(tokenHash) as
      (UserRow & { created_at: number; last_seen_at: number; expires_at: number }) | undefined;
    if (!row) return { reason: 'missing' };
    if (row.disabled === 1 || now >= row.expires_at || now - row.last_seen_at > SESSION_IDLE_MS) {
      this.db.prepare('DELETE FROM staff_sessions WHERE token_hash = ?').run(tokenHash);
      return { reason: 'expired' };
    }
    if (now - row.last_seen_at > 30_000) {
      this.db.prepare('UPDATE staff_sessions SET last_seen_at = ? WHERE token_hash = ?').run(now, tokenHash);
    }
    return { user: { kind: 'staff', id: row.id, name: row.name, role: row.role, mustChangePassword: row.must_change === 1 } };
  }

  logout(token: string | null | undefined): void {
    if (token) this.db.prepare('DELETE FROM staff_sessions WHERE token_hash = ?').run(sha256(token));
  }

  endSessionsFor(userId: string): void {
    this.db.prepare('DELETE FROM staff_sessions WHERE user_id = ?').run(userId);
  }

  /** Hourly housekeeping: expired sessions and old failure records. */
  purgeExpired(now = Date.now()): void {
    this.db.prepare('DELETE FROM staff_sessions WHERE expires_at <= ? OR last_seen_at < ?').run(now, now - SESSION_IDLE_MS);
    this.db.prepare('DELETE FROM login_failures WHERE at <= ?').run(now - LOCKOUT_WINDOW_MS);
  }

  // ---- Audit (append-only; the database refuses updates and deletes) ----

  audit(event: { user: { id: string; name: string; role: string } | null; visitId: string | null; action: string; result: 'allowed' | 'denied' }): void {
    this.db.prepare('INSERT INTO access_audit (at, user_id, user_name, role, visit_id, action, result) VALUES (?, ?, ?, ?, ?, ?, ?)')
      .run(new Date().toISOString(), event.user?.id ?? null, event.user?.name ?? null, event.user?.role ?? null,
        event.visitId, event.action.slice(0, 80), event.result);
  }

  queryAudit(filter: { visitId?: string; userId?: string; from?: string; to?: string; cursor?: number; limit?: number }): { events: AuditEvent[]; next: string | null } {
    const limit = Math.min(Math.max(filter.limit ?? 100, 1), 500);
    const clauses: string[] = [];
    const values: (string | number)[] = [];
    if (filter.visitId) { clauses.push('visit_id = ?'); values.push(filter.visitId); }
    if (filter.userId) { clauses.push('user_id = ?'); values.push(filter.userId); }
    if (filter.from) { clauses.push('at >= ?'); values.push(filter.from); }
    if (filter.to) { clauses.push('at <= ?'); values.push(filter.to); }
    if (filter.cursor) { clauses.push('id < ?'); values.push(filter.cursor); }
    const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
    const rows = this.db.prepare(`SELECT * FROM access_audit ${where} ORDER BY id DESC LIMIT ?`).all(...values, limit + 1) as
      { id: number; at: string; user_id: string | null; user_name: string | null; role: string | null; visit_id: string | null; action: string; result: 'allowed' | 'denied' }[];
    const page = rows.slice(0, limit);
    return {
      events: page.map(row => ({ id: row.id, at: row.at, userId: row.user_id, userName: row.user_name, role: row.role,
        visitId: row.visit_id, action: row.action, result: row.result })),
      next: rows.length > limit ? String(page[page.length - 1].id) : null,
    };
  }
}
