// Doctor–patient bridge (docs/api-contract-phase2.md P6): a turn-by-turn conversation, each side in their
// own language. A doctor's clinical words never reach the patient by machine translation; a doctor's other
// sentences reach the patient only after the doctor approves the translation (or untranslated, when no
// translation exists). Patients' words go to the doctor labelled as machine translation.
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { currentCarePlan } from '../domain/care-plan';
import type { LanguageCode } from '../domain/languages';
import type { Encounter } from '../domain/model';
import { doseGuard } from '../domain/notes';
import type { AiProvider } from './adapters/ai/types';
import { defaultDatabasePath } from './auth-store';
import { openNullable, openText, sealNullable, sealText } from './data-crypto';

export type Speaker = 'doctor' | 'patient';
export type TranslationStatus = 'shown' | 'proposed' | 'approved' | 'withheld';
export interface BridgeTurn {
  id: string;
  speaker: Speaker;
  language: LanguageCode;
  exactText: string;
  translation: { language: LanguageCode; text: string | null; method: 'ai' | 'none'; status: TranslationStatus; draft: boolean };
  clinical: boolean;
  at: string;
}

/** The doctor speaks English in Phase 2. */
const DOCTOR_LANGUAGE: LanguageCode = 'en';

export class BridgeError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'BridgeError'; }
}

type Row = { id: string; speaker: Speaker; language: LanguageCode; exact_text: string; to_language: LanguageCode;
  translation: string | null; method: 'ai' | 'none'; status: TranslationStatus; clinical: number; at: string };

/** Rows hold sealed text (A10); a freshly built row holds plain text and is passed with `sealed: false`. */
const toTurn = (row: Row, sealed = true): BridgeTurn => ({
  id: row.id, speaker: row.speaker, language: row.language,
  exactText: sealed ? openText(row.exact_text, 'bridge_text') : row.exact_text,
  translation: { language: row.to_language, text: sealed ? openNullable(row.translation, 'bridge_translation') : row.translation,
    method: row.method, status: row.status, draft: row.method === 'ai' },
  clinical: row.clinical === 1, at: row.at,
});

/** A sentence with a number, drug name, frequency, duration, food timing or negation is clinical. */
export function isClinical(text: string, encounter: Encounter | null): boolean {
  const drugNames = encounter ? currentCarePlan(encounter).entries.flatMap(entry => entry.item.type === 'medicine' ? [entry.item.name] : []) : [];
  return doseGuard(text, drugNames).length > 0;
}

/** What the patient may see: their own turns, and the doctor's non-clinical turns that were approved or need no translation. */
export function visibleToPatient(turn: BridgeTurn): boolean {
  if (turn.speaker === 'patient') return true;
  return !turn.clinical && (turn.translation.status === 'approved' || turn.translation.status === 'shown');
}

export class BridgeService {
  private readonly db: DatabaseSync;

  constructor(private readonly ai: AiProvider | null, path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS bridge_turns (
        id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        action_id TEXT NOT NULL UNIQUE,
        fingerprint TEXT NOT NULL,
        speaker TEXT NOT NULL CHECK (speaker IN ('doctor', 'patient')),
        language TEXT NOT NULL,
        exact_text TEXT NOT NULL,
        to_language TEXT NOT NULL,
        translation TEXT,
        method TEXT NOT NULL CHECK (method IN ('ai', 'none')),
        status TEXT NOT NULL CHECK (status IN ('shown', 'proposed', 'approved', 'withheld')),
        clinical INTEGER NOT NULL,
        at TEXT NOT NULL,
        approved_by TEXT,
        approve_action_id TEXT UNIQUE
      );
      CREATE INDEX IF NOT EXISTS bridge_turns_visit ON bridge_turns (encounter_id, at);
    `);
  }

  close(): void { this.db.close(); }

  list(encounterId: string, view: 'doctor' | 'patient'): BridgeTurn[] {
    const turns = (this.db.prepare('SELECT * FROM bridge_turns WHERE encounter_id = ? ORDER BY at, rowid').all(encounterId) as Row[]).map(row => toTurn(row));
    return view === 'patient' ? turns.filter(visibleToPatient) : turns;
  }

  private latestPatientLanguage(encounterId: string): LanguageCode | null {
    const row = this.db.prepare("SELECT language FROM bridge_turns WHERE encounter_id = ? AND speaker = 'patient' ORDER BY at DESC, rowid DESC LIMIT 1")
      .get(encounterId) as { language: LanguageCode } | undefined;
    return row?.language ?? null;
  }

  async addTurn(input: { encounterId: string; encounter: Encounter | null; speaker: Speaker; language: LanguageCode; exactText: string; actionId: string }): Promise<BridgeTurn> {
    const exactText = input.exactText.trim();
    if (!exactText || exactText.length > 500) throw new BridgeError(422, 'A turn is 1 to 500 characters.');
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new BridgeError(422, 'Valid action ID required');
    const fingerprint = createHash('sha256').update(JSON.stringify([input.encounterId, input.speaker, input.language, exactText])).digest('hex');
    const prior = this.db.prepare('SELECT * FROM bridge_turns WHERE action_id = ?').get(input.actionId) as (Row & { fingerprint: string }) | undefined;
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new BridgeError(422, 'Action ID reused with a different turn');
      return toTurn(prior);
    }

    const clinical = isClinical(exactText, input.encounter);
    const to: LanguageCode = input.speaker === 'patient' ? DOCTOR_LANGUAGE : (this.latestPatientLanguage(input.encounterId) ?? DOCTOR_LANGUAGE);
    let translation: string | null = null;
    let status: TranslationStatus;
    if (input.speaker === 'doctor' && clinical) {
      status = 'withheld'; // clinical words go through the care plan, never machine translation
    } else if (to === input.language) {
      status = 'shown';
    } else {
      translation = this.ai ? await this.ai.translate({ text: exactText, from: input.language, to }) : null;
      status = input.speaker === 'doctor' ? (translation ? 'proposed' : 'shown') : 'shown';
    }
    const row: Row = { id: `bt-${randomUUID()}`, speaker: input.speaker, language: input.language, exact_text: exactText, to_language: to,
      translation, method: translation ? 'ai' : 'none', status, clinical: clinical ? 1 : 0, at: new Date().toISOString() };
    try {
      this.db.prepare(`INSERT INTO bridge_turns (id, encounter_id, action_id, fingerprint, speaker, language, exact_text, to_language, translation, method, status, clinical, at)
        VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(row.id, input.encounterId, input.actionId, fingerprint, row.speaker, row.language,
        sealText(row.exact_text, 'bridge_text'), row.to_language, sealNullable(row.translation, 'bridge_translation'), row.method, row.status, row.clinical, row.at);
    } catch (error) {
      // A concurrent resend of the same action won the insert: return that turn.
      const again = this.db.prepare('SELECT * FROM bridge_turns WHERE action_id = ?').get(input.actionId) as Row | undefined;
      if (again) return toTurn(again);
      throw error;
    }
    return toTurn(row, false);
  }

  /** P6a: the doctor approves a proposed translation of their own non-clinical turn. */
  approve(input: { encounterId: string; turnId: string; actionId: string; approvedBy: string }): BridgeTurn {
    const row = this.db.prepare('SELECT * FROM bridge_turns WHERE id = ? AND encounter_id = ?').get(input.turnId, input.encounterId) as (Row & { approve_action_id: string | null }) | undefined;
    if (!row) throw new BridgeError(404, 'Turn not found');
    if (row.status === 'approved' && row.approve_action_id === input.actionId) return toTurn(row);
    if (row.speaker !== 'doctor' || row.clinical === 1 || row.status !== 'proposed') {
      throw new BridgeError(422, 'Only a proposed translation of a non-clinical doctor turn can be approved');
    }
    this.db.prepare("UPDATE bridge_turns SET status = 'approved', approved_by = ?, approve_action_id = ? WHERE id = ?")
      .run(input.approvedBy, input.actionId, input.turnId);
    return toTurn({ ...row, status: 'approved' }); // row came from the database, so it is still sealed
  }
}
