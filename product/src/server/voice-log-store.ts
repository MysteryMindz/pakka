// Voice activity log: every request to the staff assistant (what was heard, how it came in, what Pakka understood)
// and what happened to each prepared card (confirmed by voice or by tap, how long it took). It shows the
// "Pakka prepares, you decide" rule at work and gives measured numbers for the impact page. Words are encrypted at
// rest like the rest of the record, and a visit's rows are removed with the visit (erasure.ts).
import { randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type { SessionUser } from './auth-store';
import { defaultDatabasePath } from './auth-store';
import { openText, sealText } from './data-crypto';

export type VoiceInput = 'voice' | 'typed';
export type ConfirmedVia = 'voice' | 'tap';

export interface VoiceOutcome { kind: string; via: ConfirmedVia; ok: boolean; ms: number | null; at: string }
export interface VoiceEntry {
  id: string;
  at: string;
  user: { id: string; name: string; role: string };
  input: VoiceInput;
  language: string;
  heard: string;
  reply: string;
  encounterId: string | null;
  prepared: string[];
  provider: string;
  replyMs: number;
  outcomes: VoiceOutcome[];
}

export interface VoiceStats {
  day: string;
  requests: number;
  byInput: Record<VoiceInput, number>;
  byLanguage: Record<string, number>;
  byRole: Record<string, number>;
  prepared: number;
  confirmed: { voice: number; tap: number };
  failed: number;
  answeredByRules: number;
  /** Median time from asking to the card being done, for cards confirmed by voice and by tap (ms); null with no data. */
  medianMsToDone: { voice: number | null; tap: number | null };
  medianReplyMs: number | null;
  byKind: Record<string, number>;
  hourly: number[];
}

type EntryRow = { id: string; at: string; user_id: string; user_name: string; user_role: string; input: VoiceInput; language: string;
  heard: string; reply: string; encounter_id: string | null; prepared: string; provider: string; reply_ms: number };
type OutcomeRow = { log_id: string; at: string; kind: string; via: ConfirmedVia; ok: number; ms: number | null };

const median = (values: number[]): number | null => {
  if (!values.length) return null;
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : Math.round((sorted[middle - 1] + sorted[middle]) / 2);
};
const KINDS = new Set(['open', 'task', 'vitals', 'assign', 'reminder', 'call_next']);

/** India's calendar day for a timestamp, so "today" matches the hospital's day. */
const indiaDayOf = (iso: string) => new Date(new Date(iso).getTime() + 330 * 60_000).toISOString().slice(0, 10);

export class VoiceLogStore {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS voice_log (
        id TEXT PRIMARY KEY,
        at TEXT NOT NULL,
        day TEXT NOT NULL,
        user_id TEXT NOT NULL,
        user_name TEXT NOT NULL,
        user_role TEXT NOT NULL,
        input TEXT NOT NULL CHECK (input IN ('voice', 'typed')),
        language TEXT NOT NULL,
        heard TEXT NOT NULL,
        reply TEXT NOT NULL,
        encounter_id TEXT,
        prepared TEXT NOT NULL,
        provider TEXT NOT NULL,
        reply_ms INTEGER NOT NULL
      );
      CREATE INDEX IF NOT EXISTS voice_log_day ON voice_log (day, at);
      CREATE INDEX IF NOT EXISTS voice_log_user ON voice_log (user_id, at);
      CREATE TABLE IF NOT EXISTS voice_outcomes (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        log_id TEXT NOT NULL,
        at TEXT NOT NULL,
        kind TEXT NOT NULL,
        via TEXT NOT NULL CHECK (via IN ('voice', 'tap')),
        ok INTEGER NOT NULL,
        ms INTEGER
      );
      CREATE INDEX IF NOT EXISTS voice_outcomes_log ON voice_outcomes (log_id);
    `);
  }

  close(): void { this.db.close(); }

  record(input: { user: SessionUser; input: VoiceInput; language: string; heard: string; reply: string; encounterId: string | null;
    prepared: string[]; provider: string; replyMs: number }, now = new Date()): string {
    const id = `voice_${randomUUID()}`;
    const at = now.toISOString();
    this.db.prepare(`INSERT INTO voice_log (id, at, day, user_id, user_name, user_role, input, language, heard, reply, encounter_id, prepared, provider, reply_ms)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`).run(id, at, indiaDayOf(at), input.user.id, sealText(input.user.name, 'voice_user'), input.user.role,
      input.input, input.language.slice(0, 10), sealText(input.heard.slice(0, 500), 'voice_heard'), sealText(input.reply.slice(0, 1200), 'voice_reply'),
      input.encounterId, input.prepared.filter(kind => KINDS.has(kind)).join(','), input.provider.slice(0, 20), Math.max(0, Math.round(input.replyMs)));
    return id;
  }

  /** A card's result. Only the person who asked may report it, once per card kind and way. */
  outcome(logId: string, user: SessionUser, input: { kind: string; via: ConfirmedVia; ok: boolean; ms: number | null }, now = new Date()): boolean {
    const row = this.db.prepare('SELECT user_id, prepared FROM voice_log WHERE id = ?').get(logId) as { user_id: string; prepared: string } | undefined;
    if (!row || row.user_id !== user.id || !KINDS.has(input.kind) || !row.prepared.split(',').includes(input.kind)) return false;
    if (input.via !== 'voice' && input.via !== 'tap') return false;
    const ms = input.ms === null || !Number.isFinite(input.ms) ? null : Math.min(Math.max(Math.round(input.ms), 0), 3_600_000);
    this.db.prepare('INSERT INTO voice_outcomes (log_id, at, kind, via, ok, ms) VALUES (?, ?, ?, ?, ?, ?)').run(logId, now.toISOString(), input.kind, input.via, input.ok ? 1 : 0, ms);
    return true;
  }

  private outcomesFor(ids: string[]): Map<string, VoiceOutcome[]> {
    const map = new Map<string, VoiceOutcome[]>();
    if (!ids.length) return map;
    const rows = this.db.prepare(`SELECT log_id, at, kind, via, ok, ms FROM voice_outcomes WHERE log_id IN (${ids.map(() => '?').join(',')}) ORDER BY id`).all(...ids) as OutcomeRow[];
    for (const row of rows) map.set(row.log_id, [...(map.get(row.log_id) ?? []), { kind: row.kind, via: row.via, ok: row.ok === 1, ms: row.ms, at: row.at }]);
    return map;
  }

  /** Newest first: the user's own entries, or everyone's for an admin. */
  list(user: SessionUser, limit = 100): VoiceEntry[] {
    const rows = (user.role === 'admin'
      ? this.db.prepare('SELECT * FROM voice_log ORDER BY at DESC LIMIT ?').all(limit)
      : this.db.prepare('SELECT * FROM voice_log WHERE user_id = ? ORDER BY at DESC LIMIT ?').all(user.id, limit)) as EntryRow[];
    const outcomes = this.outcomesFor(rows.map(row => row.id));
    return rows.map(row => ({ id: row.id, at: row.at, user: { id: row.user_id, name: openText(row.user_name, 'voice_user'), role: row.user_role },
      input: row.input, language: row.language, heard: openText(row.heard, 'voice_heard'), reply: openText(row.reply, 'voice_reply'),
      encounterId: row.encounter_id, prepared: row.prepared ? row.prepared.split(',') : [], provider: row.provider, replyMs: row.reply_ms,
      outcomes: outcomes.get(row.id) ?? [] }));
  }

  /** Measured numbers for one day (the user's own, or the whole hospital for an admin). Nothing is estimated. */
  stats(user: SessionUser, day: string): VoiceStats {
    const rows = (user.role === 'admin'
      ? this.db.prepare('SELECT id, at, user_role, input, language, prepared, provider, reply_ms FROM voice_log WHERE day = ?').all(day)
      : this.db.prepare('SELECT id, at, user_role, input, language, prepared, provider, reply_ms FROM voice_log WHERE day = ? AND user_id = ?').all(day, user.id)) as
      Pick<EntryRow, 'id' | 'at' | 'user_role' | 'input' | 'language' | 'prepared' | 'provider' | 'reply_ms'>[];
    const outcomes = this.outcomesFor(rows.map(row => row.id));
    const count = <T extends string>(values: T[]) => values.reduce<Record<string, number>>((all, value) => ({ ...all, [value]: (all[value] ?? 0) + 1 }), {});
    const all = [...outcomes.values()].flat();
    const hourly = Array.from({ length: 24 }, () => 0);
    for (const row of rows) hourly[new Date(new Date(row.at).getTime() + 330 * 60_000).getUTCHours()] += 1;
    return {
      day, requests: rows.length,
      byInput: { voice: rows.filter(row => row.input === 'voice').length, typed: rows.filter(row => row.input === 'typed').length },
      byLanguage: count(rows.map(row => row.language)),
      byRole: count(rows.map(row => row.user_role)),
      prepared: rows.reduce((sum, row) => sum + (row.prepared ? row.prepared.split(',').length : 0), 0),
      confirmed: { voice: all.filter(item => item.ok && item.via === 'voice').length, tap: all.filter(item => item.ok && item.via === 'tap').length },
      failed: all.filter(item => !item.ok).length,
      answeredByRules: rows.filter(row => row.provider === 'rules').length,
      medianMsToDone: {
        voice: median(all.filter(item => item.ok && item.via === 'voice' && item.ms !== null).map(item => item.ms!)),
        tap: median(all.filter(item => item.ok && item.via === 'tap' && item.ms !== null).map(item => item.ms!)),
      },
      medianReplyMs: median(rows.map(row => row.reply_ms)),
      byKind: count(all.filter(item => item.ok).map(item => item.kind)),
      hourly,
    };
  }
}

const globalVoice = globalThis as typeof globalThis & { pakkaVoiceLogStore?: VoiceLogStore };
export function voiceLogStore(): VoiceLogStore {
  if (!globalVoice.pakkaVoiceLogStore) globalVoice.pakkaVoiceLogStore = new VoiceLogStore();
  return globalVoice.pakkaVoiceLogStore;
}
