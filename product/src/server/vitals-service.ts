// Nurse vitals records (B10, docs/api-contract-vitals.md V3–V6). Words and readings are encrypted at rest.
// A record is stored only when its readings are exactly what its own words parse to.
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { parseVitals, readingKey, vitalKinds, type VitalReading, type VitalsParse } from '../domain/vitals';
import { defaultDatabasePath } from './auth-store';
import { openNullable, openText, sealNullable, sealText } from './data-crypto';

export interface Recorder { name: string; role: string; }
export interface VitalsRecord {
  id: string;
  recordedAt: string;
  recordedBy: Recorder;
  exactText: string;
  readings: VitalReading[];
  withdrawn: { at: string; by: Recorder; reason: string } | null;
}
export type LatestReading = VitalReading & { recordId: string; recordedAt: string; recordedBy: Recorder };
export interface VitalsView { latest: LatestReading[]; records: VitalsRecord[]; rangeChecked: boolean; urgent: boolean; }
export type VitalsSummary = { recordedAt: string; flag: 'urgent' | 'outside_range' | 'normal' | 'not_checked' } | null;

export class VitalsRefusal extends Error {
  constructor(readonly status: number, readonly reason: string, message: string, readonly details: Record<string, unknown> = {}) {
    super(message);
    this.name = 'VitalsRefusal';
  }
}

type Row = { id: string; action_id: string; encounter_id: string; recorded_at: string; recorded_by_name: string; recorded_by_role: string;
  exact_text: string; readings: string; withdrawn_at: string | null; withdrawn_by_name: string | null; withdrawn_by_role: string | null;
  withdrawn_reason: string | null };

export class VitalsService {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS vitals_records (
        id TEXT PRIMARY KEY,
        action_id TEXT UNIQUE NOT NULL,
        encounter_id TEXT NOT NULL,
        recorded_at TEXT NOT NULL,
        recorded_by_name TEXT NOT NULL,
        recorded_by_role TEXT NOT NULL,
        exact_text TEXT NOT NULL,
        readings TEXT NOT NULL,
        withdrawn_at TEXT,
        withdrawn_by_name TEXT,
        withdrawn_by_role TEXT,
        withdrawn_reason TEXT
      );
      CREATE INDEX IF NOT EXISTS vitals_records_visit ON vitals_records (encounter_id, recorded_at);
    `);
  }

  close(): void { this.db.close(); }

  private toRecord(row: Row): VitalsRecord {
    return {
      id: row.id, recordedAt: row.recorded_at, recordedBy: { name: row.recorded_by_name, role: row.recorded_by_role },
      exactText: openText(row.exact_text, 'vitals'), readings: JSON.parse(openText(row.readings, 'vitals')) as VitalReading[],
      withdrawn: row.withdrawn_at ? { at: row.withdrawn_at, by: { name: row.withdrawn_by_name!, role: row.withdrawn_by_role! },
        reason: openNullable(row.withdrawn_reason, 'vitals') ?? '' } : null,
    };
  }

  records(encounterId: string): VitalsRecord[] {
    const rows = this.db.prepare('SELECT * FROM vitals_records WHERE encounter_id = ? ORDER BY recorded_at DESC, rowid DESC').all(encounterId) as Row[];
    return rows.map(row => this.toRecord(row));
  }

  /** V4: the newest reading of each kind from records still standing, plus every record. */
  view(encounterId: string, rangeChecked: boolean): VitalsView {
    const records = this.records(encounterId);
    const latest: LatestReading[] = [];
    for (const kind of vitalKinds) {
      const record = records.find(item => !item.withdrawn && item.readings.some(reading => reading.kind === kind));
      const reading = record?.readings.find(item => item.kind === kind);
      if (record && reading) latest.push({ ...reading, recordId: record.id, recordedAt: record.recordedAt, recordedBy: record.recordedBy });
    }
    return { latest, records, rangeChecked, urgent: latest.some(reading => reading.flag === 'urgent') };
  }

  /** V6: one flag for the doctor's worklist. */
  summary(encounterId: string, rangeChecked: boolean): VitalsSummary {
    const view = this.view(encounterId, rangeChecked);
    if (!view.latest.length) return null;
    const recordedAt = view.latest.map(reading => reading.recordedAt).sort().at(-1)!;
    const flags = view.latest.map(reading => reading.flag);
    const flag = flags.includes('urgent') ? 'urgent' : flags.some(item => item === 'high' || item === 'low') ? 'outside_range'
      : flags.some(item => item === 'normal') ? 'normal' : 'not_checked';
    return { recordedAt, flag };
  }

  /** V3: saves the words when the readings the nurse saw are exactly what they parse to. */
  save(input: { encounterId: string; exactText: string; readings: unknown; actionId: string; age: number | null; by: Recorder }, now = new Date()): { record: VitalsRecord; created: boolean } {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new VitalsRefusal(422, 'invalid', 'A valid action ID is required.');
    const prior = this.db.prepare('SELECT * FROM vitals_records WHERE action_id = ?').get(input.actionId) as Row | undefined;
    if (prior) {
      const record = this.toRecord(prior);
      if (prior.encounter_id !== input.encounterId || record.exactText !== input.exactText) {
        throw new VitalsRefusal(422, 'invalid', 'This action ID was already used for other words.');
      }
      return { record, created: false };
    }
    const parse: VitalsParse = parseVitals(input.exactText, input.age);
    if (parse.problems.length || !parse.readings.length) {
      throw new VitalsRefusal(422, 'problems', parse.readings.length ? 'Correct the readings marked as problems first.' : 'No reading was heard.', { parse });
    }
    const sent = Array.isArray(input.readings) ? input.readings as { kind: string; value: string; unit: string }[] : null;
    if (!sent || !sent.every(item => item && typeof item === 'object') || readingKey(sent) !== readingKey(parse.readings)) {
      throw new VitalsRefusal(409, 'readings_changed', 'These readings are not what the words say; check them again.', { parse });
    }
    const id = randomUUID();
    this.db.prepare(`INSERT INTO vitals_records (id, action_id, encounter_id, recorded_at, recorded_by_name, recorded_by_role, exact_text, readings)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).run(id, input.actionId, input.encounterId, now.toISOString(), input.by.name, input.by.role,
      sealText(input.exactText, 'vitals'), sealText(JSON.stringify(parse.readings), 'vitals'));
    return { record: this.toRecord(this.db.prepare('SELECT * FROM vitals_records WHERE id = ?').get(id) as Row), created: true };
  }

  /** V5: a withdrawn record stays visible but no longer counts. Withdrawing twice changes nothing. */
  withdraw(input: { encounterId: string; recordId: string; reason: string; by: Recorder }, now = new Date()): VitalsRecord {
    const reason = input.reason.trim();
    if (reason.length < 3 || reason.length > 200) throw new VitalsRefusal(422, 'invalid', 'Give a reason of 3 to 200 characters.');
    const row = this.db.prepare('SELECT * FROM vitals_records WHERE id = ? AND encounter_id = ?').get(input.recordId, input.encounterId) as Row | undefined;
    if (!row) throw new VitalsRefusal(404, 'not_found', 'No such vitals record for this visit.');
    if (!row.withdrawn_at) {
      this.db.prepare('UPDATE vitals_records SET withdrawn_at = ?, withdrawn_by_name = ?, withdrawn_by_role = ?, withdrawn_reason = ? WHERE id = ?')
        .run(now.toISOString(), input.by.name, input.by.role, sealNullable(reason, 'vitals'), row.id);
    }
    return this.toRecord(this.db.prepare('SELECT * FROM vitals_records WHERE id = ?').get(row.id) as Row);
  }
}
