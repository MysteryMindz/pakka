// Live updates (docs/api-contract-live.md): a short version string per topic, computed from the shared database.
// Any change to a topic's rows changes its version, whichever process made it. Versions carry no patient data.
import { createHash } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { defaultDatabasePath } from './auth-store';
import { indiaDay } from './registration-service';

export type Topic = 'queue' | 'alerts' | 'worklist' | 'content' | 'schemes' | 'tasks' | `visit:${string}`;
const VISIT_TOPIC = /^visit:([A-Za-z0-9-]{3,100})$/;

export function parseTopic(value: string): Topic | null {
  if (value === 'queue' || value === 'alerts' || value === 'worklist' || value === 'content' || value === 'schemes' || value === 'tasks') return value;
  return VISIT_TOPIC.test(value) ? value as Topic : null;
}
export const visitOfTopic = (topic: Topic): string | null => VISIT_TOPIC.exec(topic)?.[1] ?? null;

export class LiveVersions {
  private readonly db: DatabaseSync;
  private readonly cache = new Map<Topic, { at: number; version: string }>();

  constructor(path = defaultDatabasePath(), private readonly cacheMs = 1000) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec('PRAGMA busy_timeout = 5000;');
  }

  close(): void { this.db.close(); }

  /** One row of a query as text; a table that does not exist yet reads as empty. */
  private read(sql: string, ...params: (string | number)[]): string {
    try {
      return JSON.stringify(this.db.prepare(sql).all(...params));
    } catch {
      return '';
    }
  }

  private compute(topic: Topic): string {
    const day = indiaDay();
    const queue = () => [
      this.read('SELECT COUNT(*) AS n FROM registrations WHERE day = ?', day),
      this.read('SELECT COALESCE(SUM(revision), 0) AS r FROM queue_versions WHERE day = ?', day),
    ];
    const parts: string[] = [];
    if (topic === 'queue') parts.push(...queue());
    else if (topic === 'alerts') parts.push(this.read('SELECT COUNT(*) AS n, COALESCE(SUM(revision), 0) AS r, MAX(created_at) AS m FROM safety_alerts'));
    else if (topic === 'content') parts.push(this.read("SELECT kind, version, status FROM content_versions WHERE status = 'published' ORDER BY kind"));
    else if (topic === 'schemes') {
      // The desk's scheme-help list (B8): today's answers and checks.
      parts.push(this.read(`SELECT s.encounter_id, s.answered_at, s.desk_status, s.desk_checked_at FROM scheme_help s
        JOIN registrations g ON g.encounter_id = s.encounter_id WHERE g.day = ? ORDER BY s.encounter_id`, day));
    }
    else if (topic === 'tasks') parts.push(this.read('SELECT status, COUNT(*) AS n, MAX(created_at) AS m FROM staff_tasks GROUP BY status ORDER BY status'));
    else if (topic === 'worklist') {
      parts.push(...queue(),
        this.read(`SELECT e.id, e.revision FROM encounters e JOIN registrations g ON g.encounter_id = e.id WHERE g.day = ? ORDER BY e.id`, day),
        this.read(`SELECT o.encounter_id, o.kind, o.status, o.source_revision FROM outputs o JOIN registrations g ON g.encounter_id = o.encounter_id
          WHERE g.day = ? ORDER BY o.encounter_id, o.kind`, day),
        this.read(`SELECT v.encounter_id, COUNT(*) AS n, COUNT(v.withdrawn_at) AS w FROM vitals_records v JOIN registrations g ON g.encounter_id = v.encounter_id
          WHERE g.day = ? GROUP BY v.encounter_id ORDER BY v.encounter_id`, day));
    } else {
      const id = visitOfTopic(topic)!;
      parts.push(
        this.read('SELECT revision FROM encounters WHERE id = ?', id),
        this.read('SELECT kind, status, source_revision FROM outputs WHERE encounter_id = ? ORDER BY kind', id),
        this.read('SELECT COUNT(*) AS n FROM guide_progress WHERE encounter_id = ?', id),
        this.read('SELECT COUNT(*) AS n, COUNT(withdrawn_at) AS w FROM vitals_records WHERE encounter_id = ?', id),
        this.read('SELECT id, status FROM bridge_turns WHERE encounter_id = ? ORDER BY id', id),
        this.read('SELECT COUNT(*) AS n FROM care_questions WHERE encounter_id = ?', id),
        // Patient forms: a saved section, consent or witness shows on staff screens.
        this.read('SELECT COUNT(*) AS n, MAX(id) AS m FROM form_records WHERE encounter_id = ?', id),
        this.read('SELECT COUNT(*) AS n FROM queue_state WHERE encounter_id = ?', id),
        // The patient's place in the queue moves when others in the same department are called.
        this.read(`SELECT q.revision FROM queue_versions q JOIN registrations g ON g.day = q.day AND g.department_code = q.department_code
          WHERE g.encounter_id = ?`, id),
        this.read("SELECT kind, version FROM content_versions WHERE status = 'published' AND kind IN ('rooms', 'schemes') ORDER BY kind"),
        this.read('SELECT answered_at, desk_status, desk_checked_at FROM scheme_help WHERE encounter_id = ?', id),
      );
    }
    return createHash('sha256').update(`${topic}\u0000${parts.join('\u0000')}`).digest('hex').slice(0, 16);
  }

  /** The topic's current version; reads are shared for `cacheMs` so many screens cost one query. */
  version(topic: Topic, now = Date.now()): string {
    const cached = this.cache.get(topic);
    if (cached && now - cached.at < this.cacheMs) return cached.version;
    const version = this.compute(topic);
    this.cache.set(topic, { at: now, version });
    return version;
  }
}
