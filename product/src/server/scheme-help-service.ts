// Scheme help storage (B8, docs/api-contract-schemes.md S4–S6): a visit's answers and the desk's portal check.
// Answers and notes are patient data: encrypted at rest, removed with the visit, never in the audit.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { YesNoNotSure } from '../domain/schemes';
import { defaultDatabasePath } from './auth-store';
import { openNullable, openText, sealNullable, sealText } from './data-crypto';

export const deskOutcomes = ['found_on_portal', 'not_found_on_portal', 'documents_needed', 'not_checked'] as const;
export type DeskOutcome = typeof deskOutcomes[number];
export interface StoredAnswers { ayushmanCard: YesNoNotSure; rationCard: YesNoNotSure; state: string | null; }
export interface DeskState { status: 'pending' | 'checked'; checkedAt: string | null; checkedBy: string | null; outcome: DeskOutcome | null; note: string | null; }
export interface StoredSchemeHelp { encounterId: string; answers: StoredAnswers; answeredAt: string; desk: DeskState; }

export class SchemeHelpRefusal extends Error {
  constructor(readonly status: number, readonly reason: string, message: string) { super(message); this.name = 'SchemeHelpRefusal'; }
}

type Row = { encounter_id: string; answers: string; answered_at: string; answered_by_role: string; answer_action_id: string;
  desk_status: 'pending' | 'checked'; desk_outcome: DeskOutcome | null; desk_note: string | null; desk_checked_by: string | null;
  desk_checked_at: string | null; desk_action_id: string | null };

export class SchemeHelpService {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS scheme_help (
        encounter_id TEXT PRIMARY KEY,
        answers TEXT NOT NULL,
        answered_at TEXT NOT NULL,
        answered_by_role TEXT NOT NULL,
        answer_action_id TEXT NOT NULL,
        desk_status TEXT NOT NULL CHECK (desk_status IN ('pending', 'checked')),
        desk_outcome TEXT,
        desk_note TEXT,
        desk_checked_by TEXT,
        desk_checked_at TEXT,
        desk_action_id TEXT
      );
    `);
  }

  close(): void { this.db.close(); }

  private toStored(row: Row): StoredSchemeHelp {
    return { encounterId: row.encounter_id, answers: JSON.parse(openText(row.answers, 'scheme_help')) as StoredAnswers, answeredAt: row.answered_at,
      desk: { status: row.desk_status, checkedAt: row.desk_checked_at, checkedBy: row.desk_checked_by, outcome: row.desk_outcome,
        note: openNullable(row.desk_note, 'scheme_help') } };
  }

  get(encounterId: string): StoredSchemeHelp | null {
    const row = this.db.prepare('SELECT * FROM scheme_help WHERE encounter_id = ?').get(encounterId) as Row | undefined;
    return row ? this.toStored(row) : null;
  }

  /** S4: saves (or replaces) the answers. New answers need a fresh desk check. The same action ID again changes nothing. */
  saveAnswers(encounterId: string, answers: StoredAnswers, actionId: string, role: string, now = new Date()): { saved: StoredSchemeHelp; created: boolean } {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(actionId)) throw new SchemeHelpRefusal(422, 'invalid', 'A valid action ID is required.');
    const prior = this.db.prepare('SELECT * FROM scheme_help WHERE encounter_id = ?').get(encounterId) as Row | undefined;
    if (prior?.answer_action_id === actionId) return { saved: this.toStored(prior), created: false };
    this.db.prepare(`INSERT INTO scheme_help (encounter_id, answers, answered_at, answered_by_role, answer_action_id, desk_status)
      VALUES (?, ?, ?, ?, ?, 'pending')
      ON CONFLICT (encounter_id) DO UPDATE SET answers = excluded.answers, answered_at = excluded.answered_at,
        answered_by_role = excluded.answered_by_role, answer_action_id = excluded.answer_action_id,
        desk_status = 'pending', desk_outcome = NULL, desk_note = NULL, desk_checked_by = NULL, desk_checked_at = NULL, desk_action_id = NULL`)
      .run(encounterId, sealText(JSON.stringify(answers), 'scheme_help'), now.toISOString(), role, actionId);
    return { saved: this.get(encounterId)!, created: true };
  }

  /** S5: what the desk found on the official portal. Only after the patient has answered. */
  deskCheck(encounterId: string, input: { outcome: unknown; note: unknown; actionId: string; by: string }, now = new Date()): { saved: StoredSchemeHelp; created: boolean } {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new SchemeHelpRefusal(422, 'invalid', 'A valid action ID is required.');
    if (!(deskOutcomes as readonly unknown[]).includes(input.outcome)) throw new SchemeHelpRefusal(422, 'invalid', `outcome must be one of ${deskOutcomes.join(', ')}.`);
    if (input.note !== undefined && input.note !== null && (typeof input.note !== 'string' || input.note.length > 300)) {
      throw new SchemeHelpRefusal(422, 'invalid', 'note must be text of at most 300 characters.');
    }
    const prior = this.db.prepare('SELECT * FROM scheme_help WHERE encounter_id = ?').get(encounterId) as Row | undefined;
    if (!prior) throw new SchemeHelpRefusal(409, 'not_answered', 'The patient has not answered the scheme questions yet.');
    if (prior.desk_action_id === input.actionId) return { saved: this.toStored(prior), created: false };
    const note = typeof input.note === 'string' && input.note.trim() ? input.note.trim() : null;
    this.db.prepare(`UPDATE scheme_help SET desk_status = 'checked', desk_outcome = ?, desk_note = ?, desk_checked_by = ?, desk_checked_at = ?, desk_action_id = ?
      WHERE encounter_id = ?`).run(input.outcome as DeskOutcome, sealNullable(note, 'scheme_help'), input.by, now.toISOString(), input.actionId, encounterId);
    return { saved: this.get(encounterId)!, created: true };
  }

  /** S6: the visits of `day` with answers, oldest answer first. */
  listForDay(day: string, status: 'pending' | 'checked' | null): StoredSchemeHelp[] {
    const rows = this.db.prepare(`SELECT s.* FROM scheme_help s JOIN registrations g ON g.encounter_id = s.encounter_id
      WHERE g.day = ? ${status ? 'AND s.desk_status = ?' : ''} ORDER BY s.answered_at`).all(...(status ? [day, status] : [day])) as Row[];
    return rows.map(row => this.toStored(row));
  }
}
