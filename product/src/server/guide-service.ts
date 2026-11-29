// The hospital guide (B4, docs/api-contract-guide.md G2–G4): steps from the published care plan plus done marks.
// Done marks belong to one published plan revision; a republished plan starts its steps again.
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { currentCarePlan, isCareKind, planBlockers } from '../domain/care-plan';
import { buildGuide, type GuideStatus, type GuideView } from '../domain/guide';
import type { LanguageCode } from '../domain/languages';
import { defaultDatabasePath } from './auth-store';
import type { ContentStore } from './content-store';
import type { VisitSnapshot } from './store';

export class GuideRefusal extends Error {
  constructor(readonly status: number, readonly reason: string, message: string) { super(message); this.name = 'GuideRefusal'; }
}

export class GuideService {
  private readonly db: DatabaseSync;

  constructor(path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS guide_progress (
        action_id TEXT PRIMARY KEY,
        encounter_id TEXT NOT NULL,
        plan_revision INTEGER NOT NULL,
        step_id TEXT NOT NULL,
        done_at TEXT NOT NULL,
        done_by_role TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS guide_progress_visit ON guide_progress (encounter_id, plan_revision);
    `);
  }

  close(): void { this.db.close(); }

  private done(encounterId: string, planRevision: number): Map<string, string> {
    const rows = this.db.prepare('SELECT step_id, MIN(done_at) AS done_at FROM guide_progress WHERE encounter_id = ? AND plan_revision = ? GROUP BY step_id')
      .all(encounterId, planRevision) as { step_id: string; done_at: string }[];
    return new Map(rows.map(row => [row.step_id, row.done_at]));
  }

  /** G2: the guide for a visit, in `language`. */
  view(snapshot: VisitSnapshot, content: ContentStore, language: LanguageCode): GuideView {
    const playback = snapshot.outputs.patient_playback;
    const hasPlan = snapshot.encounter.facts.some(fact => isCareKind(fact.kind));
    const plan = hasPlan ? currentCarePlan(snapshot.encounter) : null;
    let status: GuideStatus = 'not_published';
    if (plan && playback.status === 'stale') status = 'stale';
    if (plan && playback.status === 'current' && playback.sourceRevision !== null && planBlockers(plan).length === 0) status = 'ready';
    const rooms = content.published('rooms');
    const revision = status === 'ready' ? playback.sourceRevision : null;
    return buildGuide({
      status, planRevision: revision, items: status === 'ready' ? plan!.entries.map(entry => entry.item) : [],
      rooms: rooms.data, helpDesk: content.published('hospital').data.helpDesk, fictional: rooms.fictional, language,
      done: revision === null ? new Map() : this.done(snapshot.encounter.id, revision),
    });
  }

  /** The step an action ID already marked done for this visit, so a repeated voice "done" repeats its result. */
  stepForAction(encounterId: string, actionId: string): { stepId: string; planRevision: number } | null {
    const row = this.db.prepare('SELECT step_id, plan_revision FROM guide_progress WHERE action_id = ? AND encounter_id = ?').get(actionId, encounterId) as
      { step_id: string; plan_revision: number } | undefined;
    return row ? { stepId: row.step_id, planRevision: row.plan_revision } : null;
  }

  /** G3: marks one step of the current guide done. The same action ID again changes nothing. */
  markDone(snapshot: VisitSnapshot, content: ContentStore, input: { stepId: string; planRevision: unknown; actionId: string; role: string; language: LanguageCode },
    now = new Date()): GuideView {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new GuideRefusal(422, 'invalid', 'A valid action ID is required.');
    const prior = this.db.prepare('SELECT encounter_id, step_id, plan_revision FROM guide_progress WHERE action_id = ?').get(input.actionId) as
      { encounter_id: string; step_id: string; plan_revision: number } | undefined;
    if (prior) {
      if (prior.encounter_id !== snapshot.encounter.id || prior.step_id !== input.stepId || prior.plan_revision !== input.planRevision) {
        throw new GuideRefusal(422, 'invalid', 'This action ID was already used for another step.');
      }
      return this.view(snapshot, content, input.language);
    }
    const view = this.view(snapshot, content, input.language);
    if (view.status !== 'ready') throw new GuideRefusal(422, 'not_ready', 'There are no steps until the doctor publishes the plan.');
    if (input.planRevision !== view.planRevision) throw new GuideRefusal(409, 'plan_changed', 'The doctor changed the plan; here are the new steps.');
    if (!view.steps.some(step => step.id === input.stepId)) throw new GuideRefusal(404, 'unknown_step', 'That step is not in the current plan.');
    this.db.prepare('INSERT INTO guide_progress (action_id, encounter_id, plan_revision, step_id, done_at, done_by_role) VALUES (?, ?, ?, ?, ?, ?)')
      .run(input.actionId, snapshot.encounter.id, view.planRevision, input.stepId, now.toISOString(), input.role);
    return this.view(snapshot, content, input.language);
  }
}
