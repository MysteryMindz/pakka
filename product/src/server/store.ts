import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { Encounter, OutputKind } from '../domain/model';
import { createEncounter } from '../domain/model';
import type { AttachmentFieldReview, AttachmentMeta } from '../domain/claims';
import { demoAngioplastyRule, evaluateClaim } from '../domain/claims';
import type { ClaimDocumentRule, ClaimRule } from '../domain/claim-rules';
import { claimRecordDigest } from './claim-digest';
import { openBytes, openNullable, openText, sealBytes, sealText } from './data-crypto';

export type OutputStatus = 'not_created' | 'current' | 'stale';
export interface OutputState { status: OutputStatus; sourceRevision: number | null; }
export interface AuditEvent {
  id: string;
  type: string;
  actorRole: string;
  factId: string | null;
  revision: number;
  at: string;
}
export interface VisitSnapshot {
  encounter: Encounter;
  attachments: AttachmentMeta[];
  acknowledgment: ClaimAcknowledgment | null;
  /** The claim package chosen for this case (desk, admin or demo seed), or null until one is chosen. */
  claimPackage: ClaimPackageSelection | null;
  outputs: Record<OutputKind, OutputState>;
  events: AuditEvent[];
}
export interface ClaimPackageSelection {
  ruleId: string;
  ruleVersion: string;
  selectedBy: { name: string; role: string };
  at: string;
}
export interface ClaimAcknowledgment {
  id: string;
  revision: number;
  sourceRevision: number;
  typedName: string;
  registration: string;
  ruleVersion: string;
  evidenceSha256: string;
  /** SHA-256 of everything the sign-off covers (see claim-digest.ts); null for sign-offs made before digests existed. */
  recordDigest: string | null;
  at: string;
}
export interface CareQuestion {
  id: string;
  exactText: string;
  planRevision: number | null;
  at: string;
}

const outputKinds: OutputKind[] = ['patient_playback', 'teachback', 'claim_pack'];

export class RevisionConflict extends Error {
  constructor(public readonly currentRevision: number) {
    super(`Stale visit revision; current revision is ${currentRevision}`);
    this.name = 'RevisionConflict';
  }
}

export class VisitStore {
  private readonly db: DatabaseSync;

  constructor(path: string) {
    if (path !== ':memory:') mkdirSync(dirname(resolve(path)), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA foreign_keys = ON;
      CREATE TABLE IF NOT EXISTS encounters (
        id TEXT PRIMARY KEY,
        revision INTEGER NOT NULL,
        payload TEXT NOT NULL
      );
      CREATE TABLE IF NOT EXISTS outputs (
        encounter_id TEXT NOT NULL,
        kind TEXT NOT NULL,
        status TEXT NOT NULL,
        source_revision INTEGER,
        PRIMARY KEY (encounter_id, kind),
        FOREIGN KEY (encounter_id) REFERENCES encounters(id)
      );
      CREATE TABLE IF NOT EXISTS audit_events (
        id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        type TEXT NOT NULL,
        actor_role TEXT NOT NULL,
        fact_id TEXT,
        revision INTEGER NOT NULL,
        at TEXT NOT NULL,
        FOREIGN KEY (encounter_id) REFERENCES encounters(id)
      );
      CREATE TABLE IF NOT EXISTS actions (
        action_id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        result_json TEXT NOT NULL,
        FOREIGN KEY (encounter_id) REFERENCES encounters(id)
      );
      CREATE TABLE IF NOT EXISTS attachments (
        encounter_id TEXT NOT NULL,
        id TEXT NOT NULL,
        name TEXT NOT NULL,
        mime TEXT NOT NULL,
        sha256 TEXT NOT NULL,
        bytes INTEGER NOT NULL,
        content BLOB NOT NULL,
        uploaded_revision INTEGER NOT NULL,
        reviewed_value TEXT,
        reviewed_by TEXT,
        reviewed_at TEXT,
        review_fields TEXT,
        PRIMARY KEY (encounter_id, id),
        FOREIGN KEY (encounter_id) REFERENCES encounters(id)
      );
      CREATE TABLE IF NOT EXISTS claim_acknowledgments (
        id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        revision INTEGER NOT NULL,
        source_revision INTEGER NOT NULL,
        typed_name TEXT NOT NULL,
        registration TEXT NOT NULL,
        rule_version TEXT NOT NULL,
        evidence_sha256 TEXT NOT NULL,
        record_digest TEXT,
        at TEXT NOT NULL,
        FOREIGN KEY (encounter_id) REFERENCES encounters(id)
      );
      CREATE TABLE IF NOT EXISTS claim_packages (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        encounter_id TEXT NOT NULL,
        rule_id TEXT NOT NULL,
        rule_version TEXT NOT NULL,
        by_name TEXT NOT NULL,
        by_role TEXT NOT NULL,
        at TEXT NOT NULL,
        FOREIGN KEY (encounter_id) REFERENCES encounters(id)
      );
      CREATE INDEX IF NOT EXISTS claim_packages_encounter ON claim_packages (encounter_id, id);
      CREATE TABLE IF NOT EXISTS care_questions (
        id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        action_id TEXT NOT NULL UNIQUE,
        exact_text TEXT NOT NULL,
        plan_revision INTEGER,
        at TEXT NOT NULL,
        FOREIGN KEY (encounter_id) REFERENCES encounters(id)
      );
    `);
    this.migrateAttachmentReviews();
    this.migrateAcknowledgmentDigests();
  }

  /**
   * Sign-offs made before record digests existed covered only one document's hash. They cannot prove which facts and
   * reviews were signed, so their prepared pack is marked out of date and the doctor signs off again.
   */
  private migrateAcknowledgmentDigests(): void {
    const columns = this.db.prepare("PRAGMA table_info('claim_acknowledgments')").all() as { name: string }[];
    if (!columns.some(column => column.name === 'record_digest')) this.db.exec('ALTER TABLE claim_acknowledgments ADD COLUMN record_digest TEXT');
    this.db.prepare(`UPDATE outputs SET status = 'stale' WHERE kind = 'claim_pack' AND status = 'current' AND encounter_id IN (
      SELECT a.encounter_id FROM claim_acknowledgments a
      WHERE a.record_digest IS NULL AND a.revision = (SELECT MAX(b.revision) FROM claim_acknowledgments b WHERE b.encounter_id = a.encounter_id))`).run();
  }

  private migrateAttachmentReviews(): void {
    const columns = this.db.prepare("PRAGMA table_info('attachments')").all() as { name: string }[];
    if (!columns.some(column => column.name === 'review_fields')) {
      this.db.exec('ALTER TABLE attachments ADD COLUMN review_fields TEXT');
    }

    const legacyRows = this.db.prepare(`SELECT encounter_id, id, reviewed_value, reviewed_by, reviewed_at
      FROM attachments WHERE review_fields IS NULL AND reviewed_value IS NOT NULL AND reviewed_by IS NOT NULL AND reviewed_at IS NOT NULL`).all() as
      { encounter_id: string; id: string; reviewed_value: string; reviewed_by: string; reviewed_at: string }[];
    const stentDocument = demoAngioplastyRule.documents.find(document => document.id === demoAngioplastyRule.documentId);
    const stentField = stentDocument?.reviewFields.length === 1 ? stentDocument.reviewFields[0] : null;
    if (!stentField) throw new Error('The angioplasty review migration needs exactly one stent-label review field');
    for (const row of legacyRows) {
      if (row.id !== demoAngioplastyRule.documentId) continue;
      const value = openText(row.reviewed_value, 'attachment_review');
      const reviews: Record<string, AttachmentFieldReview> = {
        [stentField.id]: { value, reviewedBy: row.reviewed_by, reviewedAt: row.reviewed_at },
      };
      this.db.prepare('UPDATE attachments SET review_fields = ? WHERE encounter_id = ? AND id = ?')
        .run(sealText(JSON.stringify(reviews), 'attachment_reviews'), row.encounter_id, row.id);
    }
  }

  close(): void { this.db.close(); }

  create(encounter: Encounter, seed: { claimPackage?: ClaimRule } = {}): void {
    this.db.prepare('INSERT INTO encounters (id, revision, payload) VALUES (?, ?, ?)')
      .run(encounter.id, encounter.revision, sealText(JSON.stringify(encounter), 'encounter'));
    if (seed.claimPackage) this.seedClaimPackage(encounter.id, seed.claimPackage);
  }

  /** Demo seed data only: records a synthetic case's package without a revision change (it is part of the case as created). */
  seedClaimPackage(id: string, rule: ClaimRule): void {
    if (!/^SYN-[A-Za-z0-9-]+$/.test(id)) throw new Error('Only synthetic cases may be seeded');
    this.db.prepare('INSERT INTO claim_packages (encounter_id, rule_id, rule_version, by_name, by_role, at) VALUES (?, ?, ?, ?, ?, ?)')
      .run(id, rule.id, rule.version, sealText('Synthetic demo seed', 'claim_package_by'), 'system', new Date().toISOString());
  }

  resetSyntheticCase(id: string): VisitSnapshot {
    if (!/^SYN-[A-Za-z0-9-]+$/.test(id)) throw new Error('Only synthetic cases may be reset');
    const kind = this.get(id)?.encounter.kind ?? 'inpatient';
    const fresh = createEncounter(id, kind);
    this.db.exec('BEGIN IMMEDIATE');
    try {
      this.db.prepare('DELETE FROM actions WHERE encounter_id = ?').run(id);
      this.db.prepare('DELETE FROM audit_events WHERE encounter_id = ?').run(id);
      this.db.prepare('DELETE FROM outputs WHERE encounter_id = ?').run(id);
      this.db.prepare('DELETE FROM attachments WHERE encounter_id = ?').run(id);
      this.db.prepare('DELETE FROM claim_acknowledgments WHERE encounter_id = ?').run(id);
      this.db.prepare('DELETE FROM claim_packages WHERE encounter_id = ?').run(id);
      this.db.prepare('DELETE FROM care_questions WHERE encounter_id = ?').run(id);
      this.db.prepare('DELETE FROM encounters WHERE id = ?').run(id);
      this.db.prepare('INSERT INTO encounters (id, revision, payload) VALUES (?, ?, ?)')
        .run(id, 0, sealText(JSON.stringify(fresh), 'encounter'));
      this.db.exec('COMMIT');
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
    return this.get(id)!;
  }

  get(id: string): VisitSnapshot | null {
    const row = this.db.prepare('SELECT payload FROM encounters WHERE id = ?').get(id) as { payload: string } | undefined;
    if (!row) return null;
    const outputRows = this.db.prepare('SELECT kind, status, source_revision FROM outputs WHERE encounter_id = ?').all(id) as
      { kind: OutputKind; status: OutputStatus; source_revision: number | null }[];
    const outputs = Object.fromEntries(outputKinds.map(kind => [kind, { status: 'not_created', sourceRevision: null }])) as VisitSnapshot['outputs'];
    for (const item of outputRows) outputs[item.kind] = { status: item.status, sourceRevision: item.source_revision };
    const events = this.db.prepare('SELECT id, type, actor_role, fact_id, revision, at FROM audit_events WHERE encounter_id = ? ORDER BY rowid').all(id) as
      { id: string; type: string; actor_role: string; fact_id: string | null; revision: number; at: string }[];
    const attachmentRows = this.db.prepare('SELECT id, name, mime, sha256, bytes, uploaded_revision, reviewed_value, reviewed_by, reviewed_at, review_fields FROM attachments WHERE encounter_id = ? ORDER BY id').all(id) as
      { id: string; name: string; mime: string; sha256: string; bytes: number; uploaded_revision: number; reviewed_value: string | null; reviewed_by: string | null; reviewed_at: string | null; review_fields: string | null }[];
    const acknowledgmentRow = this.db.prepare('SELECT id, revision, source_revision, typed_name, registration, rule_version, evidence_sha256, record_digest, at FROM claim_acknowledgments WHERE encounter_id = ? ORDER BY revision DESC LIMIT 1').get(id) as
      { id: string; revision: number; source_revision: number; typed_name: string; registration: string; rule_version: string; evidence_sha256: string; record_digest: string | null; at: string } | undefined;
    const packageRow = this.db.prepare('SELECT rule_id, rule_version, by_name, by_role, at FROM claim_packages WHERE encounter_id = ? ORDER BY id DESC LIMIT 1').get(id) as
      { rule_id: string; rule_version: string; by_name: string; by_role: string; at: string } | undefined;
    return {
      encounter: JSON.parse(openText(row.payload, 'encounter')) as Encounter,
      attachments: attachmentRows.map(item => ({ id: item.id, name: openText(item.name, 'attachment_name'), mime: item.mime, sha256: item.sha256, bytes: item.bytes, uploadedRevision: item.uploaded_revision,
        reviewedValue: openNullable(item.reviewed_value, 'attachment_review'), reviewedBy: item.reviewed_by, reviewedAt: item.reviewed_at,
        reviewFields: item.review_fields ? JSON.parse(openText(item.review_fields, 'attachment_reviews')) as Record<string, AttachmentFieldReview> : undefined })),
      acknowledgment: acknowledgmentRow ? { id: acknowledgmentRow.id, revision: acknowledgmentRow.revision, sourceRevision: acknowledgmentRow.source_revision, typedName: acknowledgmentRow.typed_name, registration: acknowledgmentRow.registration, ruleVersion: acknowledgmentRow.rule_version, evidenceSha256: acknowledgmentRow.evidence_sha256, recordDigest: acknowledgmentRow.record_digest, at: acknowledgmentRow.at } : null,
      claimPackage: packageRow ? { ruleId: packageRow.rule_id, ruleVersion: packageRow.rule_version,
        selectedBy: { name: openText(packageRow.by_name, 'claim_package_by'), role: packageRow.by_role }, at: packageRow.at } : null,
      outputs,
      events: events.map(event => ({ id: event.id, type: event.type, actorRole: event.actor_role, factId: event.fact_id, revision: event.revision, at: event.at }))
    };
  }

  getAttachment(encounterId: string, id: string): { meta: AttachmentMeta; bytes: Buffer } | null {
    const meta = this.get(encounterId)?.attachments.find(item => item.id === id);
    if (!meta) return null;
    const row = this.db.prepare('SELECT content FROM attachments WHERE encounter_id = ? AND id = ?').get(encounterId, id) as { content: Uint8Array } | undefined;
    return row ? { meta, bytes: Buffer.from(openBytes(row.content, 'attachment')) } : null;
  }

  listCareQuestions(encounterId: string): CareQuestion[] {
    const rows = this.db.prepare('SELECT id, exact_text, plan_revision, at FROM care_questions WHERE encounter_id = ? ORDER BY rowid')
      .all(encounterId) as { id: string; exact_text: string; plan_revision: number | null; at: string }[];
    return rows.map(row => ({ id: row.id, exactText: openText(row.exact_text, 'care_question'), planRevision: row.plan_revision, at: row.at }));
  }

  addCareQuestion(encounterId: string, actionId: string, exactText: string, planRevision: number | null): CareQuestion {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior = this.db.prepare('SELECT encounter_id, id, exact_text, plan_revision, at FROM care_questions WHERE action_id = ?')
        .get(actionId) as { encounter_id: string; id: string; exact_text: string; plan_revision: number | null; at: string } | undefined;
      if (prior) {
        const priorText = openText(prior.exact_text, 'care_question');
        if (prior.encounter_id !== encounterId || priorText !== exactText) throw new Error('Action ID reused with different input');
        this.db.exec('COMMIT');
        return { id: prior.id, exactText: priorText, planRevision: prior.plan_revision, at: prior.at };
      }
      if (!this.db.prepare('SELECT 1 FROM encounters WHERE id = ?').get(encounterId)) throw new Error('Visit not found');
      const question = { id: randomUUID(), exactText, planRevision, at: new Date().toISOString() };
      this.db.prepare('INSERT INTO care_questions (id, encounter_id, action_id, exact_text, plan_revision, at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(question.id, encounterId, actionId, sealText(exactText, 'care_question'), planRevision, question.at);
      this.db.exec('COMMIT');
      return question;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

  uploadAttachment(id: string, expectedRevision: number, actionId: string, fingerprint: string, input: { attachmentId: string; name: string; mime: string; sha256: string; bytes: Uint8Array }) {
    return this.run(id, expectedRevision, actionId, fingerprint, 'mitra', input.attachmentId, 'attachment.uploaded', encounter => {
      this.db.prepare(`INSERT INTO attachments (encounter_id, id, name, mime, sha256, bytes, content, uploaded_revision, reviewed_value, reviewed_by, reviewed_at, review_fields)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, NULL, NULL, NULL, NULL)
        ON CONFLICT(encounter_id, id) DO UPDATE SET name = excluded.name, mime = excluded.mime, sha256 = excluded.sha256,
          bytes = excluded.bytes, content = excluded.content, uploaded_revision = excluded.uploaded_revision,
          reviewed_value = NULL, reviewed_by = NULL, reviewed_at = NULL, review_fields = NULL`)
        .run(id, input.attachmentId, sealText(input.name, 'attachment_name'), input.mime, input.sha256, input.bytes.length,
          Buffer.from(sealBytes(input.bytes, 'attachment')), expectedRevision + 1);
      return { encounter: { ...encounter, revision: expectedRevision + 1 }, invalidated: ['claim_pack'] as OutputKind[] };
    });
  }

  /** Records every review field of one document at once; the caller has already validated each value against the rule. */
  reviewAttachment(id: string, expectedRevision: number, actionId: string, fingerprint: string,
    input: { document: ClaimDocumentRule; values: Record<string, string>; reviewer: string }) {
    const attachmentId = input.document.id;
    return this.run(id, expectedRevision, actionId, fingerprint, 'mitra', attachmentId, 'attachment.reviewed', encounter => {
      const attachment = this.db.prepare('SELECT id FROM attachments WHERE encounter_id = ? AND id = ?').get(id, attachmentId);
      if (!attachment) throw new Error('Attachment not found');
      const reviewedAt = new Date().toISOString();
      const reviews: Record<string, AttachmentFieldReview> = {};
      for (const field of input.document.reviewFields) {
        const value = input.values[field.id];
        if (!value) throw new Error(`${field.label} is required`);
        reviews[field.id] = { value, reviewedBy: input.reviewer, reviewedAt };
      }
      // The single-value column stays filled for one-field documents, as older records expect.
      const single = input.document.reviewFields.length === 1 ? reviews[input.document.reviewFields[0].id].value : null;
      this.db.prepare('UPDATE attachments SET reviewed_value = ?, reviewed_by = ?, reviewed_at = ?, review_fields = ? WHERE encounter_id = ? AND id = ?')
        .run(single === null ? null : sealText(single, 'attachment_review'), input.reviewer, reviewedAt,
          sealText(JSON.stringify(reviews), 'attachment_reviews'), id, attachmentId);
      return { encounter: { ...encounter, revision: expectedRevision + 1 }, invalidated: ['claim_pack'] as OutputKind[] };
    });
  }

  removeAttachment(id: string, expectedRevision: number, actionId: string, fingerprint: string, attachmentId: string) {
    return this.run(id, expectedRevision, actionId, fingerprint, 'mitra', attachmentId, 'attachment.removed', encounter => {
      const removed = this.db.prepare('DELETE FROM attachments WHERE encounter_id = ? AND id = ?').run(id, attachmentId);
      if (removed.changes === 0) throw new Error('Attachment not found');
      return { encounter: { ...encounter, revision: expectedRevision + 1 }, invalidated: ['claim_pack'] as OutputKind[] };
    });
  }

  /**
   * Chooses (or changes) the case's claim package. It is a versioned change like any other: audited, and it marks a
   * prepared claim pack out of date, because the checklist the doctor signed off no longer applies.
   */
  selectClaimPackage(id: string, expectedRevision: number, actionId: string, fingerprint: string, actorRole: string,
    input: { rule: ClaimRule; by: { name: string; role: string } }) {
    return this.run(id, expectedRevision, actionId, fingerprint, actorRole, null, 'claim_package.selected', encounter => {
      this.db.prepare('INSERT INTO claim_packages (encounter_id, rule_id, rule_version, by_name, by_role, at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(id, input.rule.id, input.rule.version, sealText(input.by.name, 'claim_package_by'), input.by.role, new Date().toISOString());
      return { encounter: { ...encounter, revision: expectedRevision + 1 }, invalidated: ['claim_pack'] as OutputKind[] };
    });
  }

  acknowledgePreparedRecord(id: string, expectedRevision: number, actionId: string, fingerprint: string, typedName: string, registration: string, rule: ClaimRule) {
    return this.run(id, expectedRevision, actionId, fingerprint, 'doctor', null, 'claim.acknowledged', encounter => {
      const snapshot = this.get(id);
      const attachments = snapshot?.attachments ?? [];
      if (snapshot?.claimPackage?.ruleId !== rule.id) throw new Error('Claim package changed; review the checklist again');
      if (!evaluateClaim(encounter, attachments, rule).ready) throw new Error('Claim checklist is not ready for acknowledgment');
      const evidence = attachments.find(item => item.id === rule.documents[0].id);
      if (!evidence) throw new Error('Reviewed document required');
      // The sign-off covers exactly this content; export recomputes it and refuses on any difference.
      const digest = claimRecordDigest(encounter, attachments, rule);
      this.db.prepare(`INSERT INTO claim_acknowledgments (id, encounter_id, revision, source_revision, typed_name, registration, rule_version, evidence_sha256, record_digest, at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`)
        .run(randomUUID(), id, expectedRevision + 1, expectedRevision, typedName, registration, rule.version, evidence.sha256, digest, new Date().toISOString());
      return { encounter: { ...encounter, revision: expectedRevision + 1 }, invalidated: [], published: ['claim_pack'] as OutputKind[] };
    });
  }

  run<T extends { encounter: Encounter; invalidated: OutputKind[]; published?: OutputKind[] }>(
    id: string,
    expectedRevision: number,
    actionId: string,
    fingerprint: string,
    actorRole: string,
    factId: string | null,
    eventType: string,
    update: (encounter: Encounter) => T
  ): T & { eventId: string } {
    this.db.exec('BEGIN IMMEDIATE');
    try {
      const prior = this.db.prepare('SELECT fingerprint, result_json FROM actions WHERE action_id = ?').get(actionId) as
        { fingerprint: string; result_json: string } | undefined;
      if (prior) {
        if (prior.fingerprint !== fingerprint) throw new Error('Action ID reused with different input');
        this.db.exec('COMMIT');
        return JSON.parse(openText(prior.result_json, 'action_result')) as T & { eventId: string };
      }

      const snapshot = this.get(id);
      if (!snapshot) throw new Error('Visit not found');
      if (snapshot.encounter.revision !== expectedRevision) throw new RevisionConflict(snapshot.encounter.revision);
      const transition = update(snapshot.encounter);
      if (transition.encounter.revision !== expectedRevision + 1) throw new Error('Command must advance visit revision once');

      this.db.prepare('UPDATE encounters SET revision = ?, payload = ? WHERE id = ?')
        .run(transition.encounter.revision, sealText(JSON.stringify(transition.encounter), 'encounter'), id);
      for (const kind of transition.invalidated) {
        this.db.prepare("UPDATE outputs SET status = 'stale' WHERE encounter_id = ? AND kind = ? AND status = 'current'")
          .run(id, kind);
      }
      for (const kind of transition.published ?? []) {
        this.db.prepare(`INSERT INTO outputs (encounter_id, kind, status, source_revision) VALUES (?, ?, 'current', ?)
          ON CONFLICT(encounter_id, kind) DO UPDATE SET status = 'current', source_revision = excluded.source_revision`)
          .run(id, kind, expectedRevision);
      }
      const eventId = randomUUID();
      this.db.prepare('INSERT INTO audit_events (id, encounter_id, type, actor_role, fact_id, revision, at) VALUES (?, ?, ?, ?, ?, ?, ?)')
        .run(eventId, id, eventType, actorRole, factId, transition.encounter.revision, new Date().toISOString());
      const result = { ...transition, eventId };
      this.db.prepare('INSERT INTO actions (action_id, encounter_id, fingerprint, result_json) VALUES (?, ?, ?, ?)')
        .run(actionId, id, fingerprint, sealText(JSON.stringify(result), 'action_result'));
      this.db.exec('COMMIT');
      return result;
    } catch (error) {
      this.db.exec('ROLLBACK');
      throw error;
    }
  }

}
