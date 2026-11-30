import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { FormRecord } from '../domain/forms';
import { defaultDatabasePath } from './auth-store';
import { openText, sealText } from './data-crypto';

type Row = { id: number; encounter_id: string; form_id: string; revision: number; body: string; at: string };

export class FormConflict extends Error {
  constructor() { super('The form changed on another screen. Reload it and try again.'); this.name = 'FormConflict'; }
}

/**
 * Filled patient forms. Append-only: each save is a new row holding the whole form (sealed with the field-level key),
 * so every earlier version stays visible. The current form is the newest row. Erasing the visit removes the rows.
 */
export class FormStore {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS form_records (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        encounter_id TEXT NOT NULL,
        form_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        body TEXT NOT NULL,
        at TEXT NOT NULL,
        UNIQUE (encounter_id, form_id, revision)
      );
      CREATE INDEX IF NOT EXISTS form_records_encounter ON form_records (encounter_id, form_id, id);
    `);
  }

  close(): void { this.db.close(); }

  private record(row: Row): FormRecord {
    return JSON.parse(openText(row.body, 'form_record')) as FormRecord;
  }

  current(encounterId: string, formId: string): FormRecord | null {
    const row = this.db.prepare('SELECT * FROM form_records WHERE encounter_id = ? AND form_id = ? ORDER BY id DESC LIMIT 1').get(encounterId, formId) as Row | undefined;
    return row ? this.record(row) : null;
  }

  /** Every saved version, newest first. */
  history(encounterId: string, formId: string, limit = 50): FormRecord[] {
    return (this.db.prepare('SELECT * FROM form_records WHERE encounter_id = ? AND form_id = ? ORDER BY id DESC LIMIT ?').all(encounterId, formId, limit) as Row[])
      .map(row => this.record(row));
  }

  /**
   * Saves the next version. `expectedRevision` is the revision the screen was showing (0 for a new form): a save
   * from a stale screen is refused rather than overwriting someone else's answers.
   */
  save(next: Omit<FormRecord, 'revision'>, expectedRevision: number): FormRecord {
    const current = this.current(next.encounterId, next.formId);
    if ((current?.revision ?? 0) !== expectedRevision) throw new FormConflict();
    const record: FormRecord = { ...next, revision: expectedRevision + 1 };
    try {
      this.db.prepare('INSERT INTO form_records (encounter_id, form_id, revision, body, at) VALUES (?, ?, ?, ?, ?)')
        .run(record.encounterId, record.formId, record.revision, sealText(JSON.stringify(record), 'form_record'), record.updatedAt);
    } catch (error) {
      if (error instanceof Error && /UNIQUE/.test(error.message)) throw new FormConflict();
      throw error;
    }
    return record;
  }

  /** Synthetic demo reset only. */
  clear(encounterId: string): void {
    this.db.prepare('DELETE FROM form_records WHERE encounter_id = ?').run(encounterId);
  }
}

const globalForms = globalThis as typeof globalThis & { pakkaFormStore?: FormStore };
export function formStore(): FormStore {
  if (!globalForms.pakkaFormStore) globalForms.pakkaFormStore = new FormStore();
  return globalForms.pakkaFormStore;
}
