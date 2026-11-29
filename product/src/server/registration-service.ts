import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Encounter, Fact } from '../domain/model';
import { answerRegistration, departmentFor, emptyRegistration, hasDangerPhrase, nextQuestion, registrationFields, type RegistrationField } from '../domain/registration';

export interface RegisterInput {
  answers: Partial<Record<RegistrationField, string>>;
  actionId: string;
  syntheticAcknowledged: boolean;
}
export interface RegistrationReceipt {
  encounterId: string;
  token: string;
  department: string;
  room: string;
  reviewNeeded: boolean;
  day: string;
}
export interface RegistrationRecord extends RegistrationReceipt { encounter: Encounter; }
export interface QueueItem { encounterId: string; token: string; room: string; status: 'waiting' | 'called'; }
export interface QueueSnapshot { departmentCode: string; revision: number; waiting: QueueItem[]; called: QueueItem[]; }
export interface TokenStatus extends RegistrationReceipt { status: 'waiting' | 'called' | 'expired'; peopleAhead: number; queueRevision: number; }
export interface SafetyAlert {
  id: string;
  exactText: string;
  status: 'pending' | 'acknowledged';
  revision: number;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
}

function indiaDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export class RegistrationService {
  private db: DatabaseSync;

  constructor(path = resolve(process.cwd(), 'data', 'pakka.db')) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS encounters (id TEXT PRIMARY KEY, revision INTEGER NOT NULL, payload TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS registrations (
        encounter_id TEXT PRIMARY KEY REFERENCES encounters(id),
        action_id TEXT UNIQUE NOT NULL,
        fingerprint TEXT NOT NULL,
        day TEXT NOT NULL,
        department_code TEXT NOT NULL,
        department TEXT NOT NULL,
        room TEXT NOT NULL,
        review_needed INTEGER NOT NULL,
        sequence INTEGER NOT NULL,
        UNIQUE (day, department_code, sequence)
      );
      CREATE TABLE IF NOT EXISTS queue_state (
        encounter_id TEXT PRIMARY KEY REFERENCES registrations(encounter_id),
        status TEXT NOT NULL CHECK (status IN ('called')),
        changed_at TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS queue_versions (
        day TEXT NOT NULL,
        department_code TEXT NOT NULL,
        revision INTEGER NOT NULL,
        PRIMARY KEY (day, department_code)
      );
      CREATE TABLE IF NOT EXISTS queue_actions (
        action_id TEXT PRIMARY KEY,
        day TEXT NOT NULL,
        department_code TEXT NOT NULL,
        encounter_id TEXT NOT NULL REFERENCES registrations(encounter_id),
        revision INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS safety_alerts (
        id TEXT PRIMARY KEY,
        action_id TEXT UNIQUE NOT NULL,
        fingerprint TEXT NOT NULL,
        exact_text TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('pending', 'acknowledged')),
        revision INTEGER NOT NULL,
        created_at TEXT NOT NULL,
        reviewed_by TEXT,
        reviewed_at TEXT,
        acknowledgment_action_id TEXT UNIQUE
      );
    `);
  }

  close(): void { this.db.close(); }

  register(input: RegisterInput): RegistrationReceipt {
    if (!input.syntheticAcknowledged) throw new Error('Synthetic demo acknowledgment required; do not enter real patient data');
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
    const fingerprint = createHash('sha256').update(JSON.stringify(input.answers)).digest('hex');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.db.prepare('SELECT encounter_id, fingerprint FROM registrations WHERE action_id = ?')
        .get(input.actionId) as { encounter_id: string; fingerprint: string } | undefined;
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new Error('Action ID reused with different answers');
        const receipt = this.get(previous.encounter_id)!;
        this.db.exec('COMMIT');
        return { encounterId: receipt.encounterId, token: receipt.token, department: receipt.department,
          room: receipt.room, reviewNeeded: receipt.reviewNeeded, day: receipt.day };
      }
      let draft = emptyRegistration();
      for (const field of registrationFields) {
        const text = input.answers[field];
        if (typeof text !== 'string') throw new Error(`Missing ${field} answer`);
        draft = answerRegistration(draft, field, text);
        if (draft.warning) throw new Error(draft.warning);
        if (draft.error) throw new Error(`${field}: ${draft.error}`);
      }
      if (nextQuestion(draft)) throw new Error(`Missing ${nextQuestion(draft)} answer`);
      const department = departmentFor(draft.fields.problem!.value, Number(draft.fields.age!.value));
      const day = indiaDay();
      const row = this.db.prepare('SELECT COALESCE(MAX(sequence), 0) + 1 AS next_number FROM registrations WHERE day = ? AND department_code = ?')
        .get(day, department.code) as { next_number: number };
      const sequence = row.next_number;
      const encounterId = `SYN-OPD-${randomUUID()}`;
      const facts: Fact[] = registrationFields.map(field => ({
        id: randomUUID(), kind: `registration_${field}`, value: draft.fields[field]!.value,
        source: { kind: 'patient_turn', id: `${input.actionId}:${field}`, exactText: draft.fields[field]!.exactText },
        status: 'confirmed', revision: 1,
      }));
      const encounter: Encounter = { id: encounterId, kind: 'opd', revision: 1, facts };
      this.db.prepare('INSERT INTO encounters (id, revision, payload) VALUES (?, ?, ?)')
        .run(encounterId, 1, JSON.stringify(encounter));
      this.db.prepare(`INSERT INTO registrations
        (encounter_id, action_id, fingerprint, day, department_code, department, room, review_needed, sequence)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(encounterId, input.actionId, fingerprint, day, department.code, department.name,
          department.room, department.reviewNeeded ? 1 : 0, sequence);
      this.db.exec('COMMIT');
      return { encounterId, token: `${department.code}-${String(sequence).padStart(3, '0')}`,
        department: department.name, room: department.room, reviewNeeded: department.reviewNeeded, day };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  get(id: string): RegistrationRecord | null {
    const row = this.db.prepare(`SELECT e.payload, r.day, r.department_code, r.department, r.room,
      r.review_needed, r.sequence FROM registrations r JOIN encounters e ON e.id = r.encounter_id
      WHERE r.encounter_id = ?`).get(id) as {
      payload: string; day: string; department_code: string; department: string;
      room: string; review_needed: number; sequence: number;
    } | undefined;
    if (!row) return null;
    return { encounterId: id, encounter: JSON.parse(row.payload) as Encounter,
      token: `${row.department_code}-${String(row.sequence).padStart(3, '0')}`,
      department: row.department, room: row.room, reviewNeeded: Boolean(row.review_needed), day: row.day };
  }

  list(): RegistrationRecord[] {
    const ids = this.db.prepare('SELECT encounter_id FROM registrations ORDER BY rowid')
      .all() as { encounter_id: string }[];
    return ids.map(row => this.get(row.encounter_id)!);
  }

  resetSyntheticRegistrations(): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const ids = this.db.prepare('SELECT encounter_id FROM registrations').all() as { encounter_id: string }[];
      if (ids.some(row => !row.encounter_id.startsWith('SYN-OPD-'))) throw new Error('Only synthetic OPD registrations may be reset');
      this.db.exec('DELETE FROM safety_alerts; DELETE FROM queue_actions; DELETE FROM queue_state; DELETE FROM queue_versions; DELETE FROM registrations;');
      const remove = this.db.prepare('DELETE FROM encounters WHERE id = ?');
      for (const row of ids) remove.run(row.encounter_id);
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  queue(departmentCode: string): QueueSnapshot {
    if (!/^[A-Z]{2}$/.test(departmentCode)) throw new Error('Invalid department code');
    const day = indiaDay();
    const version = this.db.prepare('SELECT revision FROM queue_versions WHERE day = ? AND department_code = ?')
      .get(day, departmentCode) as { revision: number } | undefined;
    const rows = this.db.prepare(`SELECT r.encounter_id, r.department_code, r.sequence, r.room,
      COALESCE(q.status, 'waiting') AS status FROM registrations r
      LEFT JOIN queue_state q ON q.encounter_id = r.encounter_id
      WHERE r.day = ? AND r.department_code = ? ORDER BY r.sequence`)
      .all(day, departmentCode) as { encounter_id: string; department_code: string; sequence: number; room: string; status: 'waiting' | 'called' }[];
    const items = rows.map(row => ({ encounterId: row.encounter_id,
      token: `${row.department_code}-${String(row.sequence).padStart(3, '0')}`,
      room: row.room, status: row.status }));
    return { departmentCode, revision: version?.revision ?? 0,
      waiting: items.filter(item => item.status === 'waiting'),
      called: items.filter(item => item.status === 'called') };
  }

  tokenStatus(id: string): TokenStatus | null {
    const receipt = this.get(id);
    if (!receipt) return null;
    if (receipt.day !== indiaDay()) return { encounterId: id, token: receipt.token,
      department: receipt.department, room: receipt.room, reviewNeeded: receipt.reviewNeeded,
      day: receipt.day, status: 'expired', peopleAhead: 0, queueRevision: 0 };
    const code = receipt.token.split('-')[0];
    const queue = this.queue(code);
    const waitingIndex = queue.waiting.findIndex(item => item.encounterId === id);
    return { encounterId: id, token: receipt.token, department: receipt.department,
      room: receipt.room, reviewNeeded: receipt.reviewNeeded, day: receipt.day,
      status: waitingIndex === -1 ? 'called' : 'waiting',
      peopleAhead: waitingIndex === -1 ? 0 : waitingIndex, queueRevision: queue.revision };
  }

  callNext(input: { departmentCode: string; expectedRevision: number; actionId: string }): QueueItem {
    if (!/^[A-Z]{2}$/.test(input.departmentCode)) throw new Error('Invalid department code');
    if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) throw new Error('Invalid queue revision');
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
    const day = indiaDay();
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior = this.db.prepare('SELECT encounter_id, day, department_code FROM queue_actions WHERE action_id = ?')
        .get(input.actionId) as { encounter_id: string; day: string; department_code: string } | undefined;
      if (prior) {
        if (prior.day !== day || prior.department_code !== input.departmentCode) throw new Error('Action ID reused for another queue');
        const registration = this.get(prior.encounter_id)!;
        this.db.exec('COMMIT');
        return { encounterId: registration.encounterId, token: registration.token, room: registration.room, status: 'called' };
      }
      const queue = this.queue(input.departmentCode);
      if (queue.revision !== input.expectedRevision) throw new Error('Queue changed; refresh and review before calling next');
      const next = queue.waiting[0];
      if (!next) throw new Error('No waiting token in this department');
      this.db.prepare('INSERT INTO queue_state (encounter_id, status, changed_at) VALUES (?, ?, ?)')
        .run(next.encounterId, 'called', new Date().toISOString());
      this.db.prepare(`INSERT INTO queue_versions (day, department_code, revision) VALUES (?, ?, 1)
        ON CONFLICT(day, department_code) DO UPDATE SET revision = revision + 1`).run(day, input.departmentCode);
      this.db.prepare('INSERT INTO queue_actions (action_id, day, department_code, encounter_id, revision) VALUES (?, ?, ?, ?, ?)')
        .run(input.actionId, day, input.departmentCode, next.encounterId, queue.revision + 1);
      this.db.exec('COMMIT');
      return { ...next, status: 'called' };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  private alertFromRow(row: Record<string, unknown>): SafetyAlert {
    return { id: String(row.id), exactText: String(row.exact_text),
      status: row.status as SafetyAlert['status'], revision: Number(row.revision),
      createdAt: String(row.created_at), reviewedBy: row.reviewed_by as string | null,
      reviewedAt: row.reviewed_at as string | null };
  }

  listSafetyAlerts(): SafetyAlert[] {
    const rows = this.db.prepare('SELECT * FROM safety_alerts ORDER BY created_at DESC, rowid DESC').all() as Record<string, unknown>[];
    return rows.map(row => this.alertFromRow(row));
  }

  createSafetyAlert(input: { exactText: string; actionId: string }): SafetyAlert {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
    if (input.exactText.length > 300 || !hasDangerPhrase(input.exactText)) throw new Error('An exact danger phrase is required');
    const fingerprint = createHash('sha256').update(input.exactText).digest('hex');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior = this.db.prepare('SELECT * FROM safety_alerts WHERE action_id = ?').get(input.actionId) as Record<string, unknown> | undefined;
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw new Error('Action ID reused with different words');
        this.db.exec('COMMIT');
        return this.alertFromRow(prior);
      }
      const id = randomUUID();
      this.db.prepare(`INSERT INTO safety_alerts
        (id, action_id, fingerprint, exact_text, status, revision, created_at)
        VALUES (?, ?, ?, ?, 'pending', 0, ?)`).run(id, input.actionId, fingerprint, input.exactText, new Date().toISOString());
      const row = this.db.prepare('SELECT * FROM safety_alerts WHERE id = ?').get(id) as Record<string, unknown>;
      this.db.exec('COMMIT');
      return this.alertFromRow(row);
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  acknowledgeSafetyAlert(input: { id: string; expectedRevision: number; actionId: string; reviewer: string }): SafetyAlert {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
    if (!input.reviewer.trim() || input.reviewer.length > 80) throw new Error('Demo nurse name required');
    if (!Number.isSafeInteger(input.expectedRevision) || input.expectedRevision < 0) throw new Error('Valid alert revision required');
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const row = this.db.prepare('SELECT * FROM safety_alerts WHERE id = ?').get(input.id) as Record<string, unknown> | undefined;
      if (!row) throw new Error('Alert not found');
      if (row.acknowledgment_action_id === input.actionId) {
        if (row.reviewed_by !== input.reviewer.trim()) throw new Error('Action ID reused with different reviewer');
        this.db.exec('COMMIT');
        return this.alertFromRow(row);
      }
      if (row.revision !== input.expectedRevision || row.status !== 'pending') throw new Error('Alert changed; refresh and review');
      this.db.prepare(`UPDATE safety_alerts SET status = 'acknowledged', revision = revision + 1,
        reviewed_by = ?, reviewed_at = ?, acknowledgment_action_id = ? WHERE id = ?`)
        .run(input.reviewer.trim(), new Date().toISOString(), input.actionId, input.id);
      const updated = this.db.prepare('SELECT * FROM safety_alerts WHERE id = ?').get(input.id) as Record<string, unknown>;
      this.db.exec('COMMIT');
      return this.alertFromRow(updated);
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }
}
