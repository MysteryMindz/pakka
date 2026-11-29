import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Encounter, Fact } from '../domain/model';
import { isLanguageCode, type LanguageCode } from '../domain/languages';
import { answerRegistration, emptyRegistration, hasDangerPhrase, nextQuestion, registrationFields, type RegistrationDraft, type RegistrationField } from '../domain/registration';
import { localized, routeDepartment, waitEstimate } from '../domain/content';
import { ContentStore } from './content-store';
import type { RegistrationSessionState } from '../domain/registration-turn';
import type { Assistance, Intake, Relation } from '../domain/intake';
import { defaultDatabasePath } from './auth-store';
import { openText, sealText } from './data-crypto';
import { dataMode } from './config';
import { newOpdVisitId } from './visit-ids';

export interface RegisterInput {
  answers: Partial<Record<RegistrationField, string>>;
  actionId: string;
  syntheticAcknowledged: boolean;
}
export interface RegisterSessionInput {
  sessionId: string;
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
  /** Language the patient registered in (voice-turn registrations only). */
  language?: LanguageCode;
}
export interface StoredSession {
  id: string;
  revision: number;
  state: RegistrationSessionState;
}

/** Sessions are short-lived synthetic drafts. */
export const SESSION_TTL_MS = 30 * 60 * 1000;

export class SessionNotFound extends Error {
  constructor() { super('Registration session not found or expired; start again'); this.name = 'SessionNotFound'; }
}
export class SessionConflict extends Error {
  constructor() { super('Registration session changed; refresh and try again'); this.name = 'SessionConflict'; }
}
export interface RegistrationRecord extends RegistrationReceipt { encounter: Encounter; }
export interface QueueItem { encounterId: string; token: string; room: string; status: 'waiting' | 'called'; }
export interface QueueSnapshot { departmentCode: string; revision: number; waiting: QueueItem[]; called: QueueItem[]; }
export interface TokenStatus extends RegistrationReceipt {
  status: 'waiting' | 'called' | 'expired';
  peopleAhead: number;
  queueRevision: number;
  /** C8: an estimate from the published department, or null (with `reason`) when no doctor is on duty. */
  estimate: { minutes: number; basis: string } | null;
  reason?: 'no_doctor_on_duty';
  /** The department's room in the patient's language (falls back to English). */
  roomDetails: { name: LocalizedText; floor: string; directions: LocalizedText } | null;
}
type LocalizedText = { text: string; language: LanguageCode; draft: boolean };
export interface SafetyAlert {
  id: string;
  exactText: string;
  status: 'pending' | 'acknowledged';
  revision: number;
  createdAt: string;
  reviewedBy: string | null;
  reviewedAt: string | null;
  /** The visit the alert was raised in, or null when it came from registration (before a visit exists). */
  encounterId: string | null;
  /** What raised it: a danger phrase the patient said, or urgent vitals the nurse saved. */
  source: 'danger_phrase' | 'vitals';
}

/** With synthetic data the user must say so; in real mode there is nothing to acknowledge. */
function requireSyntheticAcknowledgment(acknowledged: boolean): void {
  if (dataMode() === 'synthetic' && !acknowledged) throw new Error('Synthetic demo acknowledgment required; do not enter real patient data');
}

export function indiaDay(now = new Date()): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata', year: 'numeric', month: '2-digit', day: '2-digit' }).format(now);
}

export class RegistrationService {
  private db: DatabaseSync;
  private readonly content: ContentStore;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.content = new ContentStore(path);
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
      CREATE TABLE IF NOT EXISTS registration_sessions (
        id TEXT PRIMARY KEY,
        revision INTEGER NOT NULL,
        state TEXT NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS registration_turns (
        action_id TEXT PRIMARY KEY,
        session_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        result TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS consents (
        id TEXT PRIMARY KEY,
        session_id TEXT,
        encounter_id TEXT,
        version TEXT NOT NULL,
        language TEXT NOT NULL,
        accepted_at TEXT NOT NULL,
        recorded_by_user_id TEXT,
        recorded_by_name TEXT
      );
      CREATE INDEX IF NOT EXISTS consents_session ON consents (session_id);
      CREATE TABLE IF NOT EXISTS registration_rate (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        client TEXT NOT NULL,
        at INTEGER NOT NULL
      );
    `);
    // Alerts raised during a visit (the hospital guide, G5) name it; registration alerts come before a visit exists.
    const alertColumns = this.db.prepare('PRAGMA table_info(safety_alerts)').all() as { name: string }[];
    if (!alertColumns.some(column => column.name === 'encounter_id')) this.db.exec('ALTER TABLE safety_alerts ADD COLUMN encounter_id TEXT');
    if (!alertColumns.some(column => column.name === 'source')) this.db.exec("ALTER TABLE safety_alerts ADD COLUMN source TEXT NOT NULL DEFAULT 'danger_phrase'");
    // Assisted intake (B10): who helped, and who answered and consented when it was not the patient.
    const consentColumns = new Set((this.db.prepare('PRAGMA table_info(consents)').all() as { name: string }[]).map(column => column.name));
    for (const [column, type] of [['recorded_by_role', 'TEXT'], ['answered_by', "TEXT NOT NULL DEFAULT 'patient'"], ['representative_name', 'TEXT'], ['representative_relation', 'TEXT']]) {
      if (!consentColumns.has(column)) this.db.exec(`ALTER TABLE consents ADD COLUMN ${column} ${type}`);
    }
  }

  // ---- Consent (A7) and kiosk rate limit ----------------------------------------------------

  /**
   * Stores an accepted consent. `recordedBy` is the signed-in staff member for assisted registration (from the
   * login, never the request); `assistance` says whether a representative answered and consented for the patient.
   */
  recordConsent(input: { sessionId?: string | null; encounterId?: string | null; version: string; language: string;
    recordedBy?: { id: string; name: string; role?: string } | null; assistance?: Assistance }): string {
    const id = randomUUID();
    const representative = input.assistance?.representative ?? null;
    this.db.prepare(`INSERT INTO consents (id, session_id, encounter_id, version, language, accepted_at, recorded_by_user_id, recorded_by_name,
      recorded_by_role, answered_by, representative_name, representative_relation)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, input.sessionId ?? null, input.encounterId ?? null, input.version, input.language,
      new Date().toISOString(), input.recordedBy?.id ?? null, input.recordedBy?.name ?? null, input.recordedBy?.role ?? null,
      input.assistance?.answeredBy ?? 'patient', representative ? sealText(representative.name, 'consent_representative') : null,
      representative?.relation ?? null);
    return id;
  }

  /** Assisted intake for a visit: who helped and who answered (null when no consent record exists). */
  intakeFor(encounterId: string): Intake | null {
    const row = this.db.prepare('SELECT * FROM consents WHERE encounter_id = ? ORDER BY accepted_at DESC LIMIT 1').get(encounterId) as
      { recorded_by_name: string | null; recorded_by_role: string | null; answered_by: string | null; representative_name: string | null; representative_relation: string | null } | undefined;
    if (!row) return null;
    const representative = row.answered_by === 'representative' && row.representative_name
      ? { name: openText(row.representative_name, 'consent_representative'), relation: row.representative_relation as Relation } : null;
    return {
      assistedBy: row.recorded_by_name ? { name: row.recorded_by_name, role: row.recorded_by_role ?? 'desk' } : null,
      answeredBy: representative ? 'representative' : 'patient',
      representative,
    };
  }

  consentFor(input: { sessionId?: string; encounterId?: string }): { version: string; language: string; acceptedAt: string; recordedBy: string | null } | null {
    const row = (input.encounterId
      ? this.db.prepare('SELECT * FROM consents WHERE encounter_id = ? ORDER BY accepted_at DESC LIMIT 1').get(input.encounterId)
      : this.db.prepare('SELECT * FROM consents WHERE session_id = ? ORDER BY accepted_at DESC LIMIT 1').get(input.sessionId ?? '')) as
      { version: string; language: string; accepted_at: string; recorded_by_name: string | null } | undefined;
    return row ? { version: row.version, language: row.language, acceptedAt: row.accepted_at, recordedBy: row.recorded_by_name } : null;
  }

  /** New public registrations per device: at most `limit` per hour. Returns seconds to wait, or null. */
  takeRegistrationSlot(client: string, now = Date.now(), limit = 30): number | null {
    const hour = 60 * 60 * 1000;
    this.db.prepare('DELETE FROM registration_rate WHERE at <= ?').run(now - hour);
    const rows = this.db.prepare('SELECT at FROM registration_rate WHERE client = ? ORDER BY at').all(client) as { at: number }[];
    if (rows.length >= limit) return Math.ceil((rows[rows.length - limit].at + hour - now) / 1000);
    this.db.prepare('INSERT INTO registration_rate (client, at) VALUES (?, ?)').run(client, now);
    return null;
  }

  close(): void { this.content.close(); this.db.close(); }

  register(input: RegisterInput): RegistrationReceipt {
    requireSyntheticAcknowledgment(input.syntheticAcknowledged);
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
    const fingerprint = createHash('sha256').update(JSON.stringify(input.answers)).digest('hex');
    return this.issueOnce(input.actionId, fingerprint, () => {
      let draft = emptyRegistration();
      for (const field of registrationFields) {
        const text = input.answers[field];
        if (typeof text !== 'string') throw new Error(`Missing ${field} answer`);
        draft = answerRegistration(draft, field, text);
        if (draft.warning) throw new Error(draft.warning);
        if (draft.error) throw new Error(`${field}: ${draft.error}`);
      }
      if (nextQuestion(draft)) throw new Error(`Missing ${nextQuestion(draft)} answer`);
      return { draft, language: null };
    });
  }

  /** Issues the token for a completed voice-turn session (docs/api-contract.md §7). */
  registerSession(input: RegisterSessionInput): RegistrationReceipt {
    requireSyntheticAcknowledgment(input.syntheticAcknowledged);
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
    const session = this.getSession(input.sessionId);
    if (!session) throw new SessionNotFound();
    const fingerprint = createHash('sha256').update(`session:${session.id}`).digest('hex');
    const receipt = this.issueOnce(input.actionId, fingerprint, () => {
      const { draft, language } = session.state;
      if (!this.consentFor({ sessionId: session.id })) throw new Error('Consent is required before registration starts.');
      if (draft.warning) throw new Error('This registration stopped at an emergency warning; staff must help in person');
      if (nextQuestion(draft)) throw new Error(`Missing ${nextQuestion(draft)} answer`);
      return { draft, language };
    });
    // The consent given for this registration now belongs to the visit it created.
    this.db.prepare('UPDATE consents SET encounter_id = ? WHERE session_id = ? AND encounter_id IS NULL').run(receipt.encounterId, session.id);
    return receipt;
  }

  /** Idempotent token issue: the same action ID returns the same receipt; a reused ID with other input fails. */
  private issueOnce(actionId: string, fingerprint: string,
    build: () => { draft: RegistrationDraft; language: LanguageCode | null }): RegistrationReceipt {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const previous = this.db.prepare('SELECT encounter_id, fingerprint FROM registrations WHERE action_id = ?')
        .get(actionId) as { encounter_id: string; fingerprint: string } | undefined;
      if (previous) {
        if (previous.fingerprint !== fingerprint) throw new Error('Action ID reused with different answers');
        const { encounter: _encounter, ...receipt } = this.get(previous.encounter_id)!;
        this.db.exec('COMMIT');
        return receipt;
      }
      const { draft, language } = build();
      // Routing from the hospital's published content (B13); names are stored in English for staff and the board.
      const routed = routeDepartment(this.content.published('departments').data, draft.fields.problem!.value,
        Number(draft.fields.age!.value), language ?? 'en');
      const roomEntry = this.content.published('rooms').data.find(room => room.id === routed.roomId);
      const department = { code: routed.code, name: localized(routed.name, 'en').text,
        room: roomEntry ? localized(roomEntry.name, 'en').text : routed.roomId, reviewNeeded: true };
      const day = indiaDay();
      const row = this.db.prepare('SELECT COALESCE(MAX(sequence), 0) + 1 AS next_number FROM registrations WHERE day = ? AND department_code = ?')
        .get(day, department.code) as { next_number: number };
      const sequence = row.next_number;
      const encounterId = newOpdVisitId(dataMode());
      const facts: Fact[] = registrationFields.map(field => ({
        id: randomUUID(), kind: `registration_${field}`, value: draft.fields[field]!.value,
        source: { kind: 'patient_turn', id: `${actionId}:${field}`, exactText: draft.fields[field]!.exactText },
        status: 'confirmed', revision: 1,
      }));
      if (language) {
        facts.push({ id: randomUUID(), kind: 'registration_language', value: language,
          source: { kind: 'staff_entry', id: `${actionId}:language` }, status: 'confirmed', revision: 1 });
        for (const field of registrationFields) {
          const spoken = draft.fields[field]!.language;
          if (spoken) facts.push({ id: randomUUID(), kind: `registration_${field}_language`, value: spoken,
            source: { kind: 'staff_entry', id: `${actionId}:${field}:language` }, status: 'confirmed', revision: 1 });
        }
      }
      const encounter: Encounter = { id: encounterId, kind: 'opd', revision: 1, facts };
      this.db.prepare('INSERT INTO encounters (id, revision, payload) VALUES (?, ?, ?)')
        .run(encounterId, 1, sealText(JSON.stringify(encounter), 'encounter'));
      this.db.prepare(`INSERT INTO registrations
        (encounter_id, action_id, fingerprint, day, department_code, department, room, review_needed, sequence)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(encounterId, actionId, fingerprint, day, department.code, department.name,
          department.room, department.reviewNeeded ? 1 : 0, sequence);
      this.db.exec('COMMIT');
      return { encounterId, token: `${department.code}-${String(sequence).padStart(3, '0')}`,
        department: department.name, room: department.room, reviewNeeded: department.reviewNeeded, day,
        ...(language ? { language } : {}) };
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  // ---- Voice-turn sessions ----------------------------------------------------------------

  createSession(state: RegistrationSessionState, now = Date.now()): StoredSession {
    const id = randomUUID();
    this.db.prepare('INSERT INTO registration_sessions (id, revision, state, updated_at) VALUES (?, 0, ?, ?)')
      .run(id, sealText(JSON.stringify(state), 'registration_session'), now);
    return { id, revision: 0, state };
  }

  getSession(id: string, now = Date.now()): StoredSession | null {
    if (!/^[0-9a-f-]{36}$/.test(id)) return null;
    const row = this.db.prepare('SELECT id, revision, state, updated_at FROM registration_sessions WHERE id = ?')
      .get(id) as { id: string; revision: number; state: string; updated_at: number } | undefined;
    if (!row || now - row.updated_at > SESSION_TTL_MS) return null;
    const state = JSON.parse(openText(row.state, 'registration_session')) as RegistrationSessionState;
    if (!isLanguageCode(state.language)) return null;
    return { id: row.id, revision: row.revision, state };
  }

  /** A stored turn result for an action ID; throws if the ID was used for a different request. */
  findTurn(actionId: string, fingerprint: string): unknown | null {
    const row = this.db.prepare('SELECT fingerprint, result FROM registration_turns WHERE action_id = ?')
      .get(actionId) as { fingerprint: string; result: string } | undefined;
    if (!row) return null;
    if (row.fingerprint !== fingerprint) throw new Error('Action ID reused with a different answer');
    return JSON.parse(openText(row.result, 'registration_turn'));
  }

  /** Saves a turn atomically; rejects if another turn changed the session first. */
  saveTurn(input: { sessionId: string; expectedRevision: number; actionId: string; fingerprint: string;
    state: RegistrationSessionState; result: unknown; now?: number }): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const changed = this.db.prepare(`UPDATE registration_sessions SET revision = revision + 1, state = ?, updated_at = ?
        WHERE id = ? AND revision = ?`).run(sealText(JSON.stringify(input.state), 'registration_session'), input.now ?? Date.now(), input.sessionId, input.expectedRevision);
      if (changed.changes !== 1) throw new SessionConflict();
      this.db.prepare('INSERT INTO registration_turns (action_id, session_id, fingerprint, result) VALUES (?, ?, ?, ?)')
        .run(input.actionId, input.sessionId, input.fingerprint, sealText(JSON.stringify(input.result), 'registration_turn'));
      this.db.exec('COMMIT');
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
    const encounter = JSON.parse(openText(row.payload, 'encounter')) as Encounter;
    const language = encounter.facts.find(fact => fact.kind === 'registration_language')?.value;
    return { encounterId: id, encounter,
      token: `${row.department_code}-${String(row.sequence).padStart(3, '0')}`,
      department: row.department, room: row.room, reviewNeeded: Boolean(row.review_needed), day: row.day,
      ...(isLanguageCode(language) ? { language } : {}) };
  }

  list(): RegistrationRecord[] {
    const ids = this.db.prepare('SELECT encounter_id FROM registrations ORDER BY rowid')
      .all() as { encounter_id: string }[];
    return ids.map(row => this.get(row.encounter_id)!);
  }

  /** One day's registrations in the order they arrived, with their queue state. */
  listForDay(day: string): { record: RegistrationRecord; called: boolean }[] {
    const rows = this.db.prepare(`SELECT r.encounter_id, q.status FROM registrations r
      LEFT JOIN queue_state q ON q.encounter_id = r.encounter_id WHERE r.day = ? ORDER BY r.rowid`)
      .all(day) as { encounter_id: string; status: string | null }[];
    return rows.map(row => ({ record: this.get(row.encounter_id)!, called: row.status === 'called' }));
  }

  resetSyntheticRegistrations(): void {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const ids = this.db.prepare('SELECT encounter_id FROM registrations').all() as { encounter_id: string }[];
      if (ids.some(row => !row.encounter_id.startsWith('SYN-OPD-'))) throw new Error('Only synthetic OPD registrations may be reset');
      this.db.exec('DELETE FROM safety_alerts; DELETE FROM queue_actions; DELETE FROM queue_state; DELETE FROM queue_versions; DELETE FROM registrations; DELETE FROM registration_turns; DELETE FROM registration_sessions; DELETE FROM consents; DELETE FROM registration_rate;');
      // The visit engine (store.ts) keeps rows that reference these encounters; remove them first,
      // or the foreign keys roll the whole reset back. Only tables that exist in this database.
      const present = new Set((this.db.prepare("SELECT name FROM sqlite_master WHERE type = 'table'").all() as { name: string }[]).map(row => row.name));
      const dependents = ['outputs', 'audit_events', 'actions', 'attachments', 'claim_acknowledgments', 'care_questions'].filter(table => present.has(table));
      const removeDependents = dependents.map(table => this.db.prepare(`DELETE FROM ${table} WHERE encounter_id = ?`));
      const remove = this.db.prepare('DELETE FROM encounters WHERE id = ?');
      for (const row of ids) {
        for (const statement of removeDependents) statement.run(row.encounter_id);
        remove.run(row.encounter_id);
      }
      this.db.exec('COMMIT');
    } catch (error) { this.db.exec('ROLLBACK'); throw error; }
  }

  queue(departmentCode: string): QueueSnapshot {
    if (!/^[A-Z]{2,4}$/.test(departmentCode)) throw new Error('Invalid department code');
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
    const code = receipt.token.split('-')[0];
    const language = receipt.language ?? 'en';
    const department = this.content.published('departments').data.find(item => item.code === code);
    const room = department && this.content.published('rooms').data.find(item => item.id === department.roomId);
    const roomDetails = room ? { name: localized(room.name, language), floor: room.floor, directions: localized(room.directions, language) } : null;
    const base = { encounterId: id, token: receipt.token, department: receipt.department, room: receipt.room,
      reviewNeeded: receipt.reviewNeeded, day: receipt.day, ...(receipt.language ? { language: receipt.language } : {}), roomDetails };
    if (receipt.day !== indiaDay()) return { ...base, status: 'expired', peopleAhead: 0, queueRevision: 0, estimate: null };
    const queue = this.queue(code);
    const waitingIndex = queue.waiting.findIndex(item => item.encounterId === id);
    const peopleAhead = waitingIndex === -1 ? 0 : waitingIndex;
    const estimate = waitingIndex === -1 || !department ? null : waitEstimate(peopleAhead, department);
    return { ...base, status: waitingIndex === -1 ? 'called' : 'waiting', peopleAhead, queueRevision: queue.revision, estimate,
      ...(waitingIndex !== -1 && department && !estimate ? { reason: 'no_doctor_on_duty' as const } : {}) };
  }

  callNext(input: { departmentCode: string; expectedRevision: number; actionId: string }): QueueItem {
    if (!/^[A-Z]{2,4}$/.test(input.departmentCode)) throw new Error('Invalid department code');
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
    return { id: String(row.id), exactText: openText(String(row.exact_text), 'safety_alert'),
      status: row.status as SafetyAlert['status'], revision: Number(row.revision),
      createdAt: String(row.created_at), reviewedBy: row.reviewed_by as string | null,
      reviewedAt: row.reviewed_at as string | null, encounterId: (row.encounter_id as string | null) ?? null,
      source: row.source === 'vitals' ? 'vitals' : 'danger_phrase' };
  }

  listSafetyAlerts(): SafetyAlert[] {
    const rows = this.db.prepare('SELECT * FROM safety_alerts ORDER BY created_at DESC, rowid DESC').all() as Record<string, unknown>[];
    return rows.map(row => this.alertFromRow(row));
  }

  /** A danger phrase the patient said (registration, the guide). The words must hold a danger phrase. */
  createSafetyAlert(input: { exactText: string; actionId: string; encounterId?: string | null }): SafetyAlert {
    if (input.exactText.length > 300 || !hasDangerPhrase(input.exactText)) throw new Error('An exact danger phrase is required');
    return this.insertAlert({ ...input, source: 'danger_phrase' });
  }

  /**
   * Urgent vitals saved for a visit (B10 automation). `text` is written by the server from the saved readings, never
   * taken from a request.
   */
  createVitalsAlert(input: { text: string; actionId: string; encounterId: string }): SafetyAlert {
    return this.insertAlert({ exactText: input.text.slice(0, 300), actionId: input.actionId, encounterId: input.encounterId, source: 'vitals' });
  }

  private insertAlert(input: { exactText: string; actionId: string; encounterId?: string | null; source: SafetyAlert['source'] }): SafetyAlert {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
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
        (id, action_id, fingerprint, exact_text, status, revision, created_at, encounter_id, source)
        VALUES (?, ?, ?, ?, 'pending', 0, ?, ?, ?)`).run(id, input.actionId, fingerprint, sealText(input.exactText, 'safety_alert'),
        new Date().toISOString(), input.encounterId ?? null, input.source);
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
