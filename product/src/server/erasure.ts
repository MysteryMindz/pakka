// Erasure, retention and housekeeping (docs/api-contract-auth.md A10).
// A visit's data lives in several services' tables in one database; erasing it removes every row in one
// transaction and keeps only a tombstone (visit id, who, when, why), never patient data.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultDatabasePath } from './auth-store';
import { sealText } from './data-crypto';

export interface ErasureResult { visitId: string; erased: boolean; removedRows: number; removedPatientAccount: boolean; }

/** Children first, so foreign keys never block the delete. `column` is the visit id column. */
const VISIT_TABLES: { table: string; column: string }[] = [
  { table: 'queue_actions', column: 'encounter_id' },
  { table: 'queue_state', column: 'encounter_id' },
  { table: 'care_questions', column: 'encounter_id' },
  { table: 'attachments', column: 'encounter_id' },
  { table: 'claim_acknowledgments', column: 'encounter_id' },
  { table: 'actions', column: 'encounter_id' },
  { table: 'audit_events', column: 'encounter_id' },
  { table: 'outputs', column: 'encounter_id' },
  { table: 'bridge_turns', column: 'encounter_id' },
  { table: 'guide_progress', column: 'encounter_id' },
  { table: 'vitals_records', column: 'encounter_id' },
  { table: 'voice_log', column: 'encounter_id' },
  { table: 'abha_links', column: 'encounter_id' },
  { table: 'abha_consents', column: 'encounter_id' },
  { table: 'phone_calls', column: 'encounter_id' },
  { table: 'claim_case_events', column: 'encounter_id' },
  { table: 'scheme_help', column: 'encounter_id' },
  { table: 'safety_alerts', column: 'encounter_id' },
  { table: 'registrations', column: 'encounter_id' },
  { table: 'case_assignments', column: 'encounter_id' },
  { table: 'form_records', column: 'encounter_id' },
  { table: 'claim_packages', column: 'encounter_id' },
  { table: 'staff_tasks', column: 'encounter_id' },
  { table: 'patient_visits', column: 'visit_id' },
  { table: 'encounters', column: 'id' },
];

export class Erasure {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS erasures (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        visit_id TEXT NOT NULL,
        erased_at TEXT NOT NULL,
        erased_by TEXT NOT NULL,
        reason TEXT NOT NULL
      );
    `);
  }

  close(): void { this.db.close(); }

  private tables(): Set<string> {
    return new Set((this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(row => row.name));
  }

  /** Removes everything held about one visit. `by` is "admin <user id>" or "retention policy". */
  eraseVisit(visitId: string, by: string, reason: string): ErasureResult {
    const present = this.tables();
    let removedRows = 0;
    let removedPatientAccount = false;
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const existed = present.has('encounters') && Boolean(this.db.prepare('SELECT 1 FROM encounters WHERE id = ?').get(visitId));
      // Registration drafts and their saved replies, found through the consent given for this visit.
      if (present.has('consents')) {
        const sessions = (this.db.prepare('SELECT session_id FROM consents WHERE encounter_id = ? AND session_id IS NOT NULL').all(visitId) as { session_id: string }[])
          .map(row => row.session_id);
        for (const session of sessions) {
          if (present.has('registration_turns')) removedRows += Number(this.db.prepare('DELETE FROM registration_turns WHERE session_id = ?').run(session).changes);
          if (present.has('registration_sessions')) removedRows += Number(this.db.prepare('DELETE FROM registration_sessions WHERE id = ?').run(session).changes);
        }
        removedRows += Number(this.db.prepare('DELETE FROM consents WHERE encounter_id = ?').run(visitId).changes);
      }
      // Phone registration (B7): the call's saved inputs, then the call itself (below, by visit id).
      if (present.has('phone_inputs') && present.has('phone_calls')) {
        removedRows += Number(this.db.prepare('DELETE FROM phone_inputs WHERE call_id IN (SELECT id FROM phone_calls WHERE encounter_id = ?)').run(visitId).changes);
      }
      // Staff tasks about this visit: their history first (it is linked by task, not by visit), then the tasks below.
      if (present.has('staff_task_events') && present.has('staff_tasks')) {
        removedRows += Number(this.db.prepare('DELETE FROM staff_task_events WHERE task_id IN (SELECT id FROM staff_tasks WHERE encounter_id = ?)').run(visitId).changes);
      }
      const owner = present.has('patient_visits')
        ? (this.db.prepare('SELECT user_id FROM patient_visits WHERE visit_id = ?').get(visitId) as { user_id: string } | undefined)?.user_id
        : undefined;
      for (const { table, column } of VISIT_TABLES) {
        if (!present.has(table)) continue;
        const columns = this.db.prepare(`PRAGMA table_info(${table})`).all() as { name: string }[];
        if (columns.some(item => item.name === column)) removedRows += Number(this.db.prepare(`DELETE FROM ${table} WHERE ${column} = ?`).run(visitId).changes);
      }
      // A patient account with no visits left holds nothing anyone needs: remove it and its sessions.
      if (owner && present.has('staff_users')) {
        const left = (this.db.prepare('SELECT COUNT(*) AS n FROM patient_visits WHERE user_id = ?').get(owner) as { n: number }).n;
        if (left === 0) {
          if (present.has('staff_sessions')) this.db.prepare('DELETE FROM staff_sessions WHERE user_id = ?').run(owner);
          removedPatientAccount = Number(this.db.prepare("DELETE FROM staff_users WHERE id = ? AND role = 'patient'").run(owner).changes) > 0;
        }
      }
      if (existed) {
        this.db.prepare('INSERT INTO erasures (visit_id, erased_at, erased_by, reason) VALUES (?, ?, ?, ?)')
          .run(visitId, new Date().toISOString(), by, sealText(reason, 'erasure_reason'));
      }
      this.db.exec('COMMIT');
      return { visitId, erased: existed, removedRows, removedPatientAccount };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /**
   * Visits older than `retentionDays`: OPD visits by registration day, others by their first recorded
   * event. A visit with no date is never removed automatically.
   */
  expiredVisits(retentionDays: number, now = new Date()): string[] {
    const present = this.tables();
    const cutoff = new Date(now.getTime() - retentionDays * 24 * 60 * 60 * 1000);
    const cutoffDay = cutoff.toISOString().slice(0, 10);
    const ids = new Set<string>();
    if (present.has('registrations')) {
      for (const row of this.db.prepare('SELECT encounter_id FROM registrations WHERE day < ?').all(cutoffDay) as { encounter_id: string }[]) ids.add(row.encounter_id);
    }
    if (present.has('audit_events') && present.has('encounters')) {
      const notRegistered = present.has('registrations') ? 'AND e.id NOT IN (SELECT encounter_id FROM registrations)' : '';
      const rows = this.db.prepare(`SELECT e.id FROM encounters e
        WHERE (SELECT MIN(at) FROM audit_events a WHERE a.encounter_id = e.id) < ? ${notRegistered}`).all(cutoff.toISOString()) as { id: string }[];
      for (const row of rows) ids.add(row.id);
    }
    return [...ids];
  }

  /** Abandoned registration drafts (no visit) older than 30 minutes, with their replies and consent. */
  purgeAbandonedDrafts(now = Date.now()): number {
    const present = this.tables();
    if (!present.has('registration_sessions')) return 0;
    const old = (this.db.prepare('SELECT id FROM registration_sessions WHERE updated_at < ?').all(now - 30 * 60 * 1000) as { id: string }[]).map(row => row.id);
    let removed = 0;
    for (const id of old) {
      const linked = present.has('consents') && Boolean(this.db.prepare('SELECT 1 FROM consents WHERE session_id = ? AND encounter_id IS NOT NULL').get(id));
      if (linked) continue; // a finished registration's draft goes with its visit
      if (present.has('registration_turns')) this.db.prepare('DELETE FROM registration_turns WHERE session_id = ?').run(id);
      if (present.has('consents')) this.db.prepare('DELETE FROM consents WHERE session_id = ? AND encounter_id IS NULL').run(id);
      removed += Number(this.db.prepare('DELETE FROM registration_sessions WHERE id = ?').run(id).changes);
    }
    if (present.has('registration_rate')) this.db.prepare('DELETE FROM registration_rate WHERE at < ?').run(now - 60 * 60 * 1000);
    // Phone calls that never finished (B7), with their saved inputs: they hold the caller's number and words.
    if (present.has('phone_calls')) {
      const calls = (this.db.prepare("SELECT id FROM phone_calls WHERE status != 'completed' AND updated_at < ?").all(now - 30 * 60 * 1000) as { id: string }[]).map(row => row.id);
      for (const id of calls) {
        if (present.has('phone_inputs')) this.db.prepare('DELETE FROM phone_inputs WHERE call_id = ?').run(id);
        removed += Number(this.db.prepare('DELETE FROM phone_calls WHERE id = ?').run(id).changes);
      }
    }
    return removed;
  }
}

export function retentionDays(env: Record<string, string | undefined> = process.env): number | null {
  const raw = env.PAKKA_RETENTION_DAYS?.trim();
  if (!raw) return null;
  const days = Number(raw);
  if (!Number.isInteger(days) || days < 1 || days > 36500) throw new Error('PAKKA_RETENTION_DAYS must be a whole number of days (1 to 36500).');
  return days;
}
