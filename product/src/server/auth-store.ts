// Staff accounts, sessions, login lockout and the append-only access audit (docs/api-contract-auth.md).
// Self-contained (node: imports only, no TypeScript-only runtime syntax) so the one-time server command
// `npm run create-user` can import it directly with Node's built-in type stripping.
import { createHash, randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { openText, sealText } from './data-crypto.ts';

export const staffRoles = ['doctor', 'nurse', 'desk', 'admin'] as const;
export type StaffRole = typeof staffRoles[number];
/** Everyone signs in with an ID and password; patients are accounts too (docs/api-contract-auth.md A6). */
export const accountRoles = ['doctor', 'nurse', 'desk', 'admin', 'patient'] as const;
export type AccountRole = typeof accountRoles[number];

export interface StaffUser {
  id: string;
  username: string;
  name: string;
  role: AccountRole;
  disabled: boolean;
  mustChangePassword: boolean;
  lastLoginAt: string | null;
}
export interface SessionUser {
  kind: 'staff' | 'patient';
  id: string;
  username: string;
  name: string;
  role: AccountRole;
  mustChangePassword: boolean;
}
export interface PatientAccountReceipt {
  username: string;
  /** Returned only when just created or reset; null on a replay or a link to an existing account. */
  temporaryPassword: string | null;
  isNew: boolean;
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
  /** Short non-patient facts about the action (for example the content kind and version); never patient data. */
  detail: string | null;
}

export const SESSION_ABSOLUTE_MS = 8 * 60 * 60 * 1000;
export const SESSION_IDLE_MS = 30 * 60 * 1000;
export const LOCKOUT_WINDOW_MS = 15 * 60 * 1000;
export const LOCKOUT_MAX_FAILURES = 5;
/**
 * Per network address. Hospital PCs usually share one address, so this is much higher than the
 * per-username limit: one person's typos must not lock out every staff member.
 */
export const LOCKOUT_MAX_FAILURES_PER_CLIENT = 30;

/** The one database file every service uses: PAKKA_DB_PATH, or product/data/pakka.db. */
export function defaultDatabasePath(): string {
  return process.env.PAKKA_DB_PATH?.trim() || resolve(process.cwd(), 'data', 'pakka.db');
}
export const MIN_PASSWORD_LENGTH = 10;
export const MIN_PATIENT_PASSWORD_LENGTH = 8;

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

export function checkNewPassword(password: string, username: string, role: AccountRole = 'doctor'): void {
  const minimum = role === 'patient' ? MIN_PATIENT_PASSWORD_LENGTH : MIN_PASSWORD_LENGTH;
  if (typeof password !== 'string' || password.length < minimum) {
    throw new AuthError(422, `The password must be at least ${minimum} characters.`);
  }
  if (password.length > 200) throw new AuthError(422, 'The password must be at most 200 characters.');
  if (password.toLowerCase().includes(username.toLowerCase())) throw new AuthError(422, 'The password must not contain the username.');
}

const sha256 = (text: string) => createHash('sha256').update(text).digest('hex');

function randomDigits(count: number): string {
  let out = '';
  while (out.length < count) {
    const byte = randomBytes(1)[0];
    if (byte < 250) out += String(byte % 10); // reject 250-255 so every digit is equally likely
  }
  return out;
}

/** Patient passwords are typed from a slip; spaces ("4821 9370") are not part of them. */
const patientPassword = (password: string) => password.replace(/\s+/g, '');

// ---- Store ------------------------------------------------------------------------------------

type UserRow = { id: string; username: string; name: string; role: AccountRole; password_hash: string;
  must_change: number; disabled: number; last_login_at: string | null };

function toSessionUser(row: UserRow): SessionUser {
  return { kind: row.role === 'patient' ? 'patient' : 'staff', id: row.id, username: row.username, name: nameOf(row),
    role: row.role, mustChangePassword: row.must_change === 1 };
}

const nameOf = (row: UserRow) => openText(row.name, 'account_name');

function toUser(row: UserRow): StaffUser {
  return { id: row.id, username: row.username, name: nameOf(row), role: row.role, disabled: row.disabled === 1,
    mustChangePassword: row.must_change === 1, lastLoginAt: row.last_login_at };
}

export class AuthStore {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS staff_users (
        id TEXT PRIMARY KEY,
        username TEXT NOT NULL UNIQUE COLLATE NOCASE,
        name TEXT NOT NULL,
        role TEXT NOT NULL CHECK (role IN ('doctor', 'nurse', 'desk', 'admin', 'patient')),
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
      CREATE TABLE IF NOT EXISTS patient_visits (
        visit_id TEXT PRIMARY KEY,
        user_id TEXT NOT NULL REFERENCES staff_users(id),
        linked_at TEXT NOT NULL
      );
    `);
    this.allowPatientRole();
    this.addAuditDetail();
  }

  /** Adds the audit detail column to older databases (adding a column is not an update, so the triggers allow it). */
  private addAuditDetail(): void {
    const columns = this.db.prepare('PRAGMA table_info(access_audit)').all() as { name: string }[];
    if (!columns.some(column => column.name === 'detail')) this.db.exec('ALTER TABLE access_audit ADD COLUMN detail TEXT');
  }

  /** Databases created before patient accounts existed have a role check without 'patient'. */
  private allowPatientRole(): void {
    const row = this.db.prepare("SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'staff_users'").get() as { sql: string } | undefined;
    if (!row || row.sql.includes("'patient'")) return;
    this.db.exec('PRAGMA foreign_keys = OFF');
    try {
      this.db.exec(`BEGIN IMMEDIATE;
        CREATE TABLE staff_users_new (
          id TEXT PRIMARY KEY,
          username TEXT NOT NULL UNIQUE COLLATE NOCASE,
          name TEXT NOT NULL,
          role TEXT NOT NULL CHECK (role IN ('doctor', 'nurse', 'desk', 'admin', 'patient')),
          password_hash TEXT NOT NULL,
          must_change INTEGER NOT NULL,
          disabled INTEGER NOT NULL DEFAULT 0,
          created_at TEXT NOT NULL,
          last_login_at TEXT
        );
        INSERT INTO staff_users_new SELECT id, username, name, role, password_hash, must_change, disabled, created_at, last_login_at FROM staff_users;
        DROP TABLE staff_users;
        ALTER TABLE staff_users_new RENAME TO staff_users;
        COMMIT;`);
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    } finally {
      this.db.exec('PRAGMA foreign_keys = ON');
    }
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

  /** Staff accounts only; patients are managed through their visits (A6). */
  listUsers(): StaffUser[] {
    return (this.db.prepare("SELECT * FROM staff_users WHERE role != 'patient' ORDER BY username").all() as UserRow[]).map(toUser);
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
      VALUES (?, ?, ?, ?, ?, ?, 0, ?)`).run(id, username, sealText(name, 'account_name'), input.role, hashPassword(input.password),
      input.mustChangePassword === false ? 0 : 1, new Date().toISOString());
    return this.getUser(id)!;
  }

  updateUser(id: string, patch: { role?: StaffRole; disabled?: boolean; name?: string }): StaffUser {
    const row = this.userRow(id);
    if (!row || row.role === 'patient') throw new AuthError(404, 'User not found.');
    const role = patch.role ?? row.role;
    const disabled = patch.disabled ?? row.disabled === 1;
    const name = patch.name?.trim() ?? nameOf(row);
    if (!(staffRoles as readonly string[]).includes(role)) throw new AuthError(422, 'Unknown role.');
    if (!name || name.length > 80) throw new AuthError(422, 'A name of up to 80 characters is required.');
    const losesAdmin = row.role === 'admin' && row.disabled === 0 && (role !== 'admin' || disabled);
    if (losesAdmin && this.countActiveAdmins() <= 1) throw new AuthError(422, 'The last active admin cannot be disabled or demoted.');
    this.db.prepare('UPDATE staff_users SET role = ?, disabled = ?, name = ? WHERE id = ?').run(role, disabled ? 1 : 0, sealText(name, 'account_name'), id);
    // A disabled user, or one whose role changed, must sign in again.
    if (disabled || role !== row.role) this.endSessionsFor(id);
    return this.getUser(id)!;
  }

  /** Admin reset: a new initial password that must be changed at next login. */
  resetPassword(id: string, initialPassword: string): void {
    const row = this.userRow(id);
    if (!row || row.role === 'patient') throw new AuthError(404, 'User not found.');
    checkNewPassword(initialPassword, row.username);
    this.db.prepare('UPDATE staff_users SET password_hash = ?, must_change = 1 WHERE id = ?').run(hashPassword(initialPassword), id);
    this.endSessionsFor(id);
  }

  changePassword(id: string, currentPassword: string, newPassword: string): void {
    const row = this.userRow(id);
    if (!row || row.disabled) throw new AuthError(401, 'Please log in again.', 'missing');
    // Patient passwords are stored without spaces, because sign-in ignores spaces for patients.
    const normal = (password: string) => row.role === 'patient' ? patientPassword(password) : password;
    if (!verifyPassword(normal(currentPassword), row.password_hash)) throw new AuthError(401, 'The current password is wrong.');
    const next = normal(newPassword);
    checkNewPassword(next, row.username, row.role);
    if (verifyPassword(next, row.password_hash)) throw new AuthError(422, 'Choose a password different from the current one.');
    this.db.prepare('UPDATE staff_users SET password_hash = ?, must_change = 0 WHERE id = ?').run(hashPassword(next), id);
  }

  // ---- Login and sessions ----

  private recentFailures(key: string, now: number): number[] {
    return (this.db.prepare('SELECT at FROM login_failures WHERE key = ? AND at > ? ORDER BY at')
      .all(key, now - LOCKOUT_WINDOW_MS) as { at: number }[]).map(row => row.at);
  }

  private lockedFor(keys: [string, number][], now: number): number | null {
    let wait: number | null = null;
    for (const [key, limit] of keys) {
      const failures = this.recentFailures(key, now);
      if (failures.length >= limit) {
        const until = failures[failures.length - limit] + LOCKOUT_WINDOW_MS;
        wait = Math.max(wait ?? 0, Math.ceil((until - now) / 1000));
      }
    }
    return wait;
  }

  /** Returns a new session token (only ever given to the cookie) and the user. */
  login(username: string, password: string, clientKey: string, now = Date.now()): { token: string; user: SessionUser } {
    const userKey = `user:${username.trim().toLowerCase()}`;
    const clientKeyName = `client:${clientKey}`;
    const wait = this.lockedFor([[userKey, LOCKOUT_MAX_FAILURES], [clientKeyName, LOCKOUT_MAX_FAILURES_PER_CLIENT]], now);
    if (wait !== null) throw new AuthError(429, 'Too many failed attempts. Try again later.', 'locked', wait);
    const row = this.db.prepare('SELECT * FROM staff_users WHERE username = ?').get(username.trim()) as UserRow | undefined;
    const typed = row?.role === 'patient' ? patientPassword(password) : password;
    const ok = verifyPassword(typed, row?.password_hash ?? DUMMY_HASH) && row !== undefined && row.disabled === 0;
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
    const user = toSessionUser(row);
    this.audit({ user, visitId: null, action: 'auth.login', result: 'allowed' });
    return { token, user };
  }

  /**
   * The user for a session token, or why there is none. Refreshes the idle timer unless `touch` is false (a live
   * update stream re-checks its session without counting as activity, so an unattended screen still logs out).
   */
  session(token: string | null | undefined, now = Date.now(), touch = true): { user: SessionUser } | { reason: 'missing' | 'expired' } {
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
    if (touch && now - row.last_seen_at > 30_000) {
      this.db.prepare('UPDATE staff_sessions SET last_seen_at = ? WHERE token_hash = ?').run(now, tokenHash);
    }
    return { user: toSessionUser(row) };
  }

  // ---- Patient accounts (A6) ----

  private newPatientUsername(): string {
    for (let attempt = 0; attempt < 20; attempt++) {
      const username = `P-${randomDigits(7)}`;
      if (!this.db.prepare('SELECT 1 FROM staff_users WHERE username = ?').get(username)) return username;
    }
    throw new Error('Could not allocate a patient ID');
  }

  private static displayPassword(digits: string): string {
    return `${digits.slice(0, 4)} ${digits.slice(4)}`;
  }

  /**
   * Creates the patient's account for a newly registered visit, once. A repeat call for the same visit
   * returns the same patient ID with no password (it was shown only the first time).
   */
  createPatientForVisit(visitId: string, name: string): PatientAccountReceipt {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existing = this.db.prepare(`SELECT u.username FROM patient_visits v JOIN staff_users u ON u.id = v.user_id
        WHERE v.visit_id = ?`).get(visitId) as { username: string } | undefined;
      if (existing) {
        this.db.exec('COMMIT');
        return { username: existing.username, temporaryPassword: null, isNew: true };
      }
      const username = this.newPatientUsername();
      const digits = randomDigits(8);
      const id = `u_${randomUUID()}`;
      const now = new Date().toISOString();
      this.db.prepare(`INSERT INTO staff_users (id, username, name, role, password_hash, must_change, disabled, created_at)
        VALUES (?, ?, ?, 'patient', ?, 0, 0, ?)`).run(id, username, sealText(name.trim().slice(0, 80) || 'Patient', 'account_name'), hashPassword(digits), now);
      this.db.prepare('INSERT INTO patient_visits (visit_id, user_id, linked_at) VALUES (?, ?, ?)').run(visitId, id, now);
      this.db.exec('COMMIT');
      return { username, temporaryPassword: AuthStore.displayPassword(digits), isNew: true };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** Test or migration use: a patient account with a chosen password, linked to a visit. */
  createPatientWithPassword(visitId: string, name: string, password: string): StaffUser {
    const normal = patientPassword(password);
    checkNewPassword(normal, 'P-', 'patient');
    const created = this.createPatientForVisit(visitId, name);
    const row = this.db.prepare('SELECT * FROM staff_users WHERE username = ?').get(created.username) as UserRow;
    this.db.prepare('UPDATE staff_users SET password_hash = ? WHERE id = ?').run(hashPassword(normal), row.id);
    return this.getUser(row.id)!;
  }

  /**
   * Desk links a visit to a returning patient's existing account (never automatic by mobile).
   * An account created for this visit that was never used is removed.
   */
  linkVisitToPatient(visitId: string, username: string): PatientAccountReceipt {
    const target = this.db.prepare("SELECT * FROM staff_users WHERE username = ? AND role = 'patient'").get(username.trim()) as UserRow | undefined;
    if (!target) throw new AuthError(404, 'No patient with that ID.');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.db.prepare('SELECT user_id FROM patient_visits WHERE visit_id = ?').get(visitId) as { user_id: string } | undefined;
      this.db.prepare(`INSERT INTO patient_visits (visit_id, user_id, linked_at) VALUES (?, ?, ?)
        ON CONFLICT(visit_id) DO UPDATE SET user_id = excluded.user_id, linked_at = excluded.linked_at`)
        .run(visitId, target.id, new Date().toISOString());
      if (previous && previous.user_id !== target.id) {
        const old = this.userRow(previous.user_id);
        const otherVisits = (this.db.prepare('SELECT COUNT(*) AS n FROM patient_visits WHERE user_id = ?').get(previous.user_id) as { n: number }).n;
        if (old && old.role === 'patient' && old.last_login_at === null && otherVisits === 0) {
          this.endSessionsFor(old.id);
          this.db.prepare('DELETE FROM staff_users WHERE id = ?').run(old.id);
        }
      }
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    this.endSessionsFor(target.id); // the visit list changed; sign in again to see it
    return { username: target.username, temporaryPassword: null, isNew: false };
  }

  /** Desk reset for a forgotten patient password: new 8-digit password, old sessions end. */
  resetPatientPassword(username: string): PatientAccountReceipt {
    const row = this.db.prepare("SELECT * FROM staff_users WHERE username = ? AND role = 'patient'").get(username.trim()) as UserRow | undefined;
    if (!row) throw new AuthError(404, 'No patient with that ID.');
    const digits = randomDigits(8);
    this.db.prepare('UPDATE staff_users SET password_hash = ? WHERE id = ?').run(hashPassword(digits), row.id);
    this.endSessionsFor(row.id);
    return { username: row.username, temporaryPassword: AuthStore.displayPassword(digits), isNew: false };
  }

  /** The patient's visits, newest link first. */
  patientVisits(userId: string): string[] {
    return (this.db.prepare('SELECT visit_id FROM patient_visits WHERE user_id = ? ORDER BY linked_at DESC, rowid DESC')
      .all(userId) as { visit_id: string }[]).map(row => row.visit_id);
  }

  patientOwnsVisit(userId: string, visitId: string): boolean {
    return Boolean(this.db.prepare('SELECT 1 FROM patient_visits WHERE user_id = ? AND visit_id = ?').get(userId, visitId));
  }

  /** The same patient account's other visits, newest link first (for the doctor's pre-visit summary). */
  otherVisitsOfPatient(visitId: string): string[] {
    return (this.db.prepare(`SELECT visit_id FROM patient_visits WHERE user_id = (SELECT user_id FROM patient_visits WHERE visit_id = ?)
      AND visit_id != ? ORDER BY linked_at DESC`).all(visitId, visitId) as { visit_id: string }[]).map(row => row.visit_id);
  }

  patientForVisit(visitId: string): string | null {
    const row = this.db.prepare(`SELECT u.username FROM patient_visits v JOIN staff_users u ON u.id = v.user_id WHERE v.visit_id = ?`)
      .get(visitId) as { username: string } | undefined;
    return row?.username ?? null;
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

  audit(event: { user: { id: string; name: string; role: string } | null; visitId: string | null; action: string; result: 'allowed' | 'denied'; detail?: string | null }): void {
    this.db.prepare('INSERT INTO access_audit (at, user_id, user_name, role, visit_id, action, result, detail) VALUES (?, ?, ?, ?, ?, ?, ?, ?)')
      // A patient's name is patient data: the audit keeps only their account id and role.
      .run(new Date().toISOString(), event.user?.id ?? null, event.user && event.user.role !== 'patient' ? event.user.name : null, event.user?.role ?? null,
        event.visitId, event.action.slice(0, 80), event.result, event.detail ? event.detail.slice(0, 300) : null);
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
      { id: number; at: string; user_id: string | null; user_name: string | null; role: string | null; visit_id: string | null; action: string; result: 'allowed' | 'denied'; detail: string | null }[];
    const page = rows.slice(0, limit);
    return {
      events: page.map(row => ({ id: row.id, at: row.at, userId: row.user_id, userName: row.user_name, role: row.role,
        visitId: row.visit_id, action: row.action, result: row.result, detail: row.detail ?? null })),
      next: rows.length > limit ? String(page[page.length - 1].id) : null,
    };
  }
}
