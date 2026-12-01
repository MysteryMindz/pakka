// ABHA links and consent requests (SIMULATED health exchange, domain/abha.ts). A visit may be linked to one ABHA number;
// a doctor or nurse asks for the patient's records from other hospitals; the patient says yes or no; a yes lasts a
// set number of hours and can be withdrawn. Words and names are encrypted at rest, and a visit's rows go with the visit.
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { consentStatusAt, type ConsentStatus, type RecordType } from '../domain/abha';
import { defaultDatabasePath } from './auth-store';
import { openNullable, openText, sealNullable, sealText } from './data-crypto';

export interface AbhaLink { encounterId: string; abha: string; address: string | null; method: 'existing' | 'created_with_aadhaar_otp'; linkedAt: string; linkedBy: string }
export interface ConsentRequest {
  id: string;
  encounterId: string;
  abha: string;
  requester: { id: string; name: string; role: string };
  purpose: string;
  types: RecordType[];
  hours: number;
  status: ConsentStatus;
  requestedAt: string;
  decidedAt: string | null;
  expiresAt: string | null;
  /** How the patient answered: on their own screen, or in person with a staff member holding the device. */
  decidedVia: 'patient_voice' | 'patient_tap' | 'assisted' | null;
  /** The patient's exact words when they answered by voice. */
  words: string | null;
  assistedBy: string | null;
}

type LinkRow = { encounter_id: string; abha: string; address: string | null; method: AbhaLink['method']; linked_at: string; linked_by: string };
type ConsentRow = { id: string; encounter_id: string; abha: string; requester_id: string; requester_name: string; requester_role: string; purpose: string; types: string; hours: number;
  status: ConsentStatus; requested_at: string; decided_at: string | null; expires_at: string | null; decided_via: ConsentRequest['decidedVia']; words: string | null; assisted_by: string | null };

export class HealthIdError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'HealthIdError'; }
}

export class HealthIdStore {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS abha_links (
        encounter_id TEXT PRIMARY KEY,
        abha TEXT NOT NULL,
        address TEXT,
        method TEXT NOT NULL,
        linked_at TEXT NOT NULL,
        linked_by TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS abha_links_abha ON abha_links (abha);
      CREATE TABLE IF NOT EXISTS abha_consents (
        id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        abha TEXT NOT NULL,
        requester_id TEXT NOT NULL,
        requester_name TEXT NOT NULL,
        requester_role TEXT NOT NULL,
        purpose TEXT NOT NULL,
        types TEXT NOT NULL,
        hours INTEGER NOT NULL,
        status TEXT NOT NULL,
        requested_at TEXT NOT NULL,
        decided_at TEXT,
        expires_at TEXT,
        decided_via TEXT,
        words TEXT,
        assisted_by TEXT
      );
      CREATE INDEX IF NOT EXISTS abha_consents_encounter ON abha_consents (encounter_id, requested_at);
    `);
  }

  close(): void { this.db.close(); }

  link(encounterId: string): AbhaLink | null {
    const row = this.db.prepare('SELECT * FROM abha_links WHERE encounter_id = ?').get(encounterId) as LinkRow | undefined;
    return row ? { encounterId: row.encounter_id, abha: row.abha, address: openNullable(row.address, 'abha_address'), method: row.method, linkedAt: row.linked_at, linkedBy: openText(row.linked_by, 'abha_staff') } : null;
  }

  setLink(input: { encounterId: string; abha: string; address: string | null; method: AbhaLink['method']; by: string }): AbhaLink {
    this.db.prepare(`INSERT INTO abha_links (encounter_id, abha, address, method, linked_at, linked_by) VALUES (?, ?, ?, ?, ?, ?)
      ON CONFLICT(encounter_id) DO UPDATE SET abha = excluded.abha, address = excluded.address, method = excluded.method, linked_at = excluded.linked_at, linked_by = excluded.linked_by`)
      .run(input.encounterId, input.abha, sealNullable(input.address, 'abha_address'), input.method, new Date().toISOString(), sealText(input.by, 'abha_staff'));
    // A different ABHA means the old requests were about someone else's records: they end.
    this.db.prepare("UPDATE abha_consents SET status = 'revoked', decided_at = COALESCE(decided_at, ?) WHERE encounter_id = ? AND abha != ? AND status IN ('requested', 'granted')")
      .run(new Date().toISOString(), input.encounterId, input.abha);
    return this.link(input.encounterId)!;
  }

  /** Other visits at this hospital linked to the same ABHA (the records that follow the patient here). */
  otherVisits(abha: string, encounterId: string): string[] {
    return (this.db.prepare('SELECT encounter_id FROM abha_links WHERE abha = ? AND encounter_id != ? ORDER BY linked_at DESC LIMIT 10').all(abha, encounterId) as { encounter_id: string }[])
      .map(row => row.encounter_id);
  }

  private toConsent(row: ConsentRow, now = new Date()): ConsentRequest {
    const base = { status: row.status, requestedAt: row.requested_at, expiresAt: row.expires_at };
    return { id: row.id, encounterId: row.encounter_id, abha: row.abha, requester: { id: row.requester_id, name: openText(row.requester_name, 'abha_staff'), role: row.requester_role },
      purpose: openText(row.purpose, 'abha_purpose'), types: row.types.split(',') as RecordType[], hours: row.hours, status: consentStatusAt(base, now),
      requestedAt: row.requested_at, decidedAt: row.decided_at, expiresAt: row.expires_at, decidedVia: row.decided_via,
      words: openNullable(row.words, 'abha_words'), assistedBy: openNullable(row.assisted_by, 'abha_staff') };
  }

  consents(encounterId: string, now = new Date()): ConsentRequest[] {
    return (this.db.prepare('SELECT * FROM abha_consents WHERE encounter_id = ? ORDER BY requested_at DESC LIMIT 20').all(encounterId) as ConsentRow[]).map(row => this.toConsent(row, now));
  }

  consent(id: string, now = new Date()): ConsentRequest | null {
    const row = this.db.prepare('SELECT * FROM abha_consents WHERE id = ?').get(id) as ConsentRow | undefined;
    return row ? this.toConsent(row, now) : null;
  }

  request(input: { encounterId: string; abha: string; requester: { id: string; name: string; role: string }; purpose: string; types: RecordType[]; hours: number }): ConsentRequest {
    const open = this.consents(input.encounterId).find(item => item.requester.id === input.requester.id && item.status === 'requested');
    if (open) return open; // one waiting request per person is enough
    const id = `consent_${randomUUID()}`;
    this.db.prepare(`INSERT INTO abha_consents (id, encounter_id, abha, requester_id, requester_name, requester_role, purpose, types, hours, status, requested_at)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'requested', ?)`).run(id, input.encounterId, input.abha, input.requester.id, sealText(input.requester.name, 'abha_staff'), input.requester.role,
      sealText(input.purpose, 'abha_purpose'), input.types.join(','), input.hours, new Date().toISOString());
    return this.consent(id)!;
  }

  decide(id: string, input: { decision: 'granted' | 'denied'; via: NonNullable<ConsentRequest['decidedVia']>; words: string | null; assistedBy: string | null }, now = new Date()): ConsentRequest {
    const current = this.consent(id, now);
    if (!current) throw new HealthIdError(404, 'Consent request not found.');
    if (current.status !== 'requested') throw new HealthIdError(409, current.status === 'expired' ? 'This request has expired. Ask again.' : 'This request was already answered.');
    const expiresAt = input.decision === 'granted' ? new Date(now.getTime() + current.hours * 3600_000).toISOString() : null;
    this.db.prepare('UPDATE abha_consents SET status = ?, decided_at = ?, expires_at = ?, decided_via = ?, words = ?, assisted_by = ? WHERE id = ?')
      .run(input.decision, now.toISOString(), expiresAt, input.via, sealNullable(input.words?.slice(0, 300) ?? null, 'abha_words'), sealNullable(input.assistedBy, 'abha_staff'), id);
    return this.consent(id, now)!;
  }

  revoke(id: string, now = new Date()): ConsentRequest {
    const current = this.consent(id, now);
    if (!current) throw new HealthIdError(404, 'Consent request not found.');
    if (current.status !== 'granted' && current.status !== 'requested') throw new HealthIdError(409, 'Only an open or allowed request can be withdrawn.');
    this.db.prepare("UPDATE abha_consents SET status = 'revoked', decided_at = ? WHERE id = ?").run(now.toISOString(), id);
    return this.consent(id, now)!;
  }

  /** The consent that lets this person see the records now, if any. */
  activeGrant(encounterId: string, userId: string, now = new Date()): ConsentRequest | null {
    return this.consents(encounterId, now).find(item => item.status === 'granted' && item.requester.id === userId) ?? null;
  }
}

const globalStore = globalThis as typeof globalThis & { pakkaHealthIdStore?: HealthIdStore };
export function healthIdStore(): HealthIdStore {
  if (!globalStore.pakkaHealthIdStore) globalStore.pakkaHealthIdStore = new HealthIdStore();
  return globalStore.pakkaHealthIdStore;
}
