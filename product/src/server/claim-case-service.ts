// Ayushman desk case tracker storage (B12, docs/api-contract-claim-case.md). Synthetic cases only, like the claim pack,
// until official package rules are loaded. References and notes are encrypted at rest.
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import {
  caseEventKinds, caseStatus, CaseEventRefused, checkEvent, claimCountdown, eventLabel, nextSteps,
  type CaseEvent, type CaseEventKind, type ClaimTimingRule,
} from '../domain/claim-case';
import { defaultDatabasePath } from './auth-store';
import { openNullable, sealNullable } from './data-crypto';

type Row = { id: string; encounter_id: string; action_id: string; kind: CaseEventKind; at: string; reference: string | null; note: string | null;
  recorded_by_name: string; recorded_by_role: string; recorded_at: string; withdrawn_at: string | null; withdrawn_by_name: string | null;
  withdrawn_by_role: string | null; withdrawn_reason: string | null };

export interface ClaimCaseView {
  encounterId: string;
  status: ReturnType<typeof caseStatus>;
  events: (CaseEvent & { label: string })[];
  next: { kind: CaseEventKind; label: string }[];
  countdown: ReturnType<typeof claimCountdown>;
  rule: ClaimTimingRule & { illustrative: true };
}

export { CaseEventRefused };

export class ClaimCaseService {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS claim_case_events (
        id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        action_id TEXT UNIQUE NOT NULL,
        kind TEXT NOT NULL,
        at TEXT NOT NULL,
        reference TEXT,
        note TEXT,
        recorded_by_name TEXT NOT NULL,
        recorded_by_role TEXT NOT NULL,
        recorded_at TEXT NOT NULL,
        withdrawn_at TEXT,
        withdrawn_by_name TEXT,
        withdrawn_by_role TEXT,
        withdrawn_reason TEXT
      );
      CREATE INDEX IF NOT EXISTS claim_case_events_visit ON claim_case_events (encounter_id, at);
    `);
  }

  close(): void { this.db.close(); }

  private toEvent(row: Row): CaseEvent {
    return { id: row.id, kind: row.kind, at: row.at, reference: openNullable(row.reference, 'claim_case'), note: openNullable(row.note, 'claim_case'),
      recordedBy: { name: row.recorded_by_name, role: row.recorded_by_role }, recordedAt: row.recorded_at,
      withdrawn: row.withdrawn_at ? { at: row.withdrawn_at, by: { name: row.withdrawn_by_name!, role: row.withdrawn_by_role! }, reason: openNullable(row.withdrawn_reason, 'claim_case') ?? '' } : null };
  }

  events(encounterId: string): CaseEvent[] {
    return (this.db.prepare('SELECT * FROM claim_case_events WHERE encounter_id = ? ORDER BY at, recorded_at').all(encounterId) as Row[]).map(row => this.toEvent(row));
  }

  view(encounterId: string, rule: ClaimTimingRule, now = new Date()): ClaimCaseView {
    const events = this.events(encounterId);
    return {
      encounterId, status: caseStatus(events),
      events: events.map(event => ({ ...event, label: eventLabel(event.kind) })),
      next: nextSteps(events, now).map(kind => ({ kind, label: eventLabel(kind) })),
      countdown: claimCountdown(events, rule, now),
      rule: { id: rule.id, version: rule.version, claimTargetDays: rule.claimTargetDays, claimTargetSource: rule.claimTargetSource, illustrative: true },
    };
  }

  /** Records one step after checking its order and fields. The same action ID again returns the same step. */
  record(input: { encounterId: string; kind: unknown; at: unknown; reference: unknown; note: unknown; actionId: string; by: { name: string; role: string } },
    now = new Date()): { event: CaseEvent; created: boolean } {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new CaseEventRefused('A valid action ID is required.');
    const prior = this.db.prepare('SELECT * FROM claim_case_events WHERE action_id = ?').get(input.actionId) as Row | undefined;
    if (prior) {
      if (prior.encounter_id !== input.encounterId || prior.kind !== input.kind) throw new CaseEventRefused('This action ID was already used for another step.');
      return { event: this.toEvent(prior), created: false };
    }
    if (!(caseEventKinds as readonly unknown[]).includes(input.kind)) throw new CaseEventRefused(`kind must be one of ${caseEventKinds.join(', ')}.`);
    const text = (value: unknown, max: number, name: string) => {
      if (value === undefined || value === null || value === '') return null;
      if (typeof value !== 'string' || value.trim().length > max) throw new CaseEventRefused(`${name} must be text of at most ${max} characters.`);
      return value.trim() || null;
    };
    const kind = input.kind as CaseEventKind;
    const at = typeof input.at === 'string' ? input.at : '';
    const reference = text(input.reference, 60, 'reference');
    const note = text(input.note, 300, 'note');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      checkEvent(this.events(input.encounterId), { kind, at, reference, note }, now);
      const id = randomUUID();
      this.db.prepare(`INSERT INTO claim_case_events (id, encounter_id, action_id, kind, at, reference, note, recorded_by_name, recorded_by_role, recorded_at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, input.encounterId, input.actionId, kind, new Date(at).toISOString(),
        sealNullable(reference, 'claim_case'), sealNullable(note, 'claim_case'), input.by.name, input.by.role, now.toISOString());
      this.db.exec('COMMIT');
      return { event: this.toEvent(this.db.prepare('SELECT * FROM claim_case_events WHERE id = ?').get(id) as Row), created: true };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  /** A wrong entry is withdrawn with a reason (it stays visible); a later step that depended on it must go first. */
  withdraw(input: { encounterId: string; eventId: string; reason: string; by: { name: string; role: string } }, now = new Date()): CaseEvent {
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) throw new CaseEventRefused('Give a reason of 3 to 200 characters.');
    const row = this.db.prepare('SELECT * FROM claim_case_events WHERE id = ? AND encounter_id = ?').get(input.eventId, input.encounterId) as Row | undefined;
    if (!row) throw new CaseEventRefused('No such step for this case.');
    if (!row.withdrawn_at) {
      const others = this.events(input.encounterId).filter(event => event.id !== row.id);
      const dependents: Record<CaseEventKind, CaseEventKind[]> = {
        admitted: ['preauth_requested', 'discharged'], preauth_requested: ['preauth_query', 'preauth_approved', 'preauth_rejected'],
        preauth_query: ['preauth_query_answered'], preauth_query_answered: [], preauth_approved: ['claim_submitted'], preauth_rejected: [],
        discharged: ['claim_submitted'], claim_submitted: [],
      };
      const blocking = others.find(event => !event.withdrawn && dependents[row.kind].includes(event.kind));
      if (blocking) throw new CaseEventRefused(`Withdraw "${eventLabel(blocking.kind)}" first; it depends on this step.`);
      this.db.prepare('UPDATE claim_case_events SET withdrawn_at = ?, withdrawn_by_name = ?, withdrawn_by_role = ?, withdrawn_reason = ? WHERE id = ?')
        .run(now.toISOString(), input.by.name, input.by.role, sealNullable(reason, 'claim_case'), row.id);
    }
    return this.toEvent(this.db.prepare('SELECT * FROM claim_case_events WHERE id = ?').get(row.id) as Row);
  }
}
