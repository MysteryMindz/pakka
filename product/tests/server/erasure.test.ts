import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consentTexts } from '../../src/domain/consent';
import { AuthStore } from '../../src/server/auth-store';
import { BridgeService } from '../../src/server/bridge-service';
import { Erasure } from '../../src/server/erasure';
import { runHousekeeping } from '../../src/server/housekeeping';
import { realModeProblems } from '../../src/server/real-mode';
import { RegistrationService } from '../../src/server/registration-service';
import { RegistrationTurns } from '../../src/server/registration-turns';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;
let path: string;
let registration: RegistrationService;
let visits: VisitService;
let auth: AuthStore;
let bridge: BridgeService;
let erasure: Erasure;

beforeEach(() => {
  vi.stubEnv('PAKKA_DATA_MODE', '');
  vi.stubEnv('PAKKA_RETENTION_DAYS', '');
  path = join(tmpdir(), `pakka-erase-${randomUUID()}.db`);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  auth = new AuthStore(path);
  bridge = new BridgeService(null, path);
  erasure = new Erasure(path);
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaErasure']) delete (globalThis as Global)[key];
  registration.close(); visits.close(); auth.close(); bridge.close(); erasure.close();
  rmSync(path, { force: true });
});

/** A registered visit with data in every service: consent, draft, plan, question, document-free bridge, patient account. */
async function fullVisit() {
  const turns = new RegistrationTurns(registration, null);
  let view = await turns.turn({ sessionId: null, language: 'en', exactText: '', field: null, sttLanguage: null, actionId: randomUUID(),
    consent: { version: consentTexts.en.version, language: 'en', accepted: true } });
  for (const exactText of ['Ramesh Nayak', '45', 'male', '9841023456', 'Ganjam Odisha', 'Fever', '3 days']) {
    view = await turns.turn({ sessionId: view.sessionId, language: 'en', exactText, field: null, sttLanguage: null, actionId: randomUUID() });
  }
  const receipt = registration.registerSession({ sessionId: view.sessionId, actionId: randomUUID(), syntheticAcknowledged: true });
  const id = receipt.encounterId;
  const [item] = visits.structureCarePlan(id, { actorRole: 'doctor', notesText: 'Cetirizine 10 mg once daily for 5 days', language: 'en' }).items;
  visits.execute({ encounterId: id, expectedRevision: visits.get(id)!.encounter.revision, actionId: randomUUID(), actorRole: 'doctor',
    command: { type: 'propose', factId: item.factId, kind: item.kind, value: item.value, source: { kind: 'staff_turn', id: randomUUID(), exactText: item.exactText }, actorRole: 'doctor' } });
  visits.askCareQuestion({ encounterId: id, actionId: randomUUID(), exactText: 'Can I drink tea?' });
  await bridge.addTurn({ encounterId: id, encounter: null, speaker: 'patient', language: 'en', exactText: 'I feel hot at night', actionId: randomUUID() });
  const account = auth.createPatientForVisit(id, 'Ramesh Nayak');
  return { id, sessionId: view.sessionId, account };
}

function rowsFor(id: string, sessionId: string): Record<string, number> {
  const db = new DatabaseSync(path);
  const count = (sql: string, value: string) => (db.prepare(sql).get(value) as { n: number }).n;
  const result = {
    encounters: count('SELECT COUNT(*) AS n FROM encounters WHERE id = ?', id),
    registrations: count('SELECT COUNT(*) AS n FROM registrations WHERE encounter_id = ?', id),
    events: count('SELECT COUNT(*) AS n FROM audit_events WHERE encounter_id = ?', id),
    actions: count('SELECT COUNT(*) AS n FROM actions WHERE encounter_id = ?', id),
    questions: count('SELECT COUNT(*) AS n FROM care_questions WHERE encounter_id = ?', id),
    bridge: count('SELECT COUNT(*) AS n FROM bridge_turns WHERE encounter_id = ?', id),
    consents: count('SELECT COUNT(*) AS n FROM consents WHERE encounter_id = ?', id),
    drafts: count('SELECT COUNT(*) AS n FROM registration_sessions WHERE id = ?', sessionId),
    draftTurns: count('SELECT COUNT(*) AS n FROM registration_turns WHERE session_id = ?', sessionId),
    patientLinks: count('SELECT COUNT(*) AS n FROM patient_visits WHERE visit_id = ?', id),
  };
  db.close();
  return result;
}

describe('erasure (A10)', () => {
  it('removes every row about a visit across services, the unused patient account, and keeps a tombstone', async () => {
    const { id, sessionId, account } = await fullVisit();
    expect(Object.values(rowsFor(id, sessionId)).every(n => n > 0)).toBe(true);
    const result = erasure.eraseVisit(id, 'admin u_1', 'Patient asked for erasure at the desk');
    expect(result).toMatchObject({ visitId: id, erased: true, removedPatientAccount: true });
    expect(Object.values(rowsFor(id, sessionId)).every(n => n === 0)).toBe(true);
    expect(() => auth.login(account.username, account.temporaryPassword!, 'c')).toThrow(/Wrong/);
    const db = new DatabaseSync(path);
    const tombstone = db.prepare('SELECT visit_id, erased_by, reason FROM erasures').get() as { visit_id: string; erased_by: string; reason: string };
    db.close();
    expect(tombstone).toMatchObject({ visit_id: id, erased_by: 'admin u_1' });
    expect(erasure.eraseVisit(id, 'admin u_1', 'again')).toMatchObject({ erased: false });
  });

  it('also removes the visit\'s care team, its staff tasks and their history', async () => {
    const { id } = await fullVisit();
    const { CareTeamStore } = await import('../../src/server/care-team-store');
    const { TaskStore } = await import('../../src/server/task-store');
    const team = new CareTeamStore(path);
    const tasks = new TaskStore(path);
    const nurse = { kind: 'staff' as const, id: 'n1', username: 'n1', name: 'Nurse One', role: 'nurse' as const, mustChangePassword: false };
    team.assign(id, 'doctor', { id: 'd1', name: 'Dr One' }, nurse);
    tasks.create({ actionId: randomUUID(), encounterId: id, sender: nurse, recipient: { id: 'd1', name: 'Dr One', role: 'doctor' }, title: 'Check', message: 'Please review', transcript: 'Please review' });
    const db = new DatabaseSync(path);
    const count = (sql: string) => (db.prepare(sql).get(id) as { n: number }).n;
    const events = 'SELECT COUNT(*) AS n FROM staff_task_events WHERE task_id IN (SELECT id FROM staff_tasks WHERE encounter_id = ?)';
    expect([count('SELECT COUNT(*) AS n FROM case_assignments WHERE encounter_id = ?'), count('SELECT COUNT(*) AS n FROM staff_tasks WHERE encounter_id = ?'), count(events)]).toEqual([1, 1, 1]);
    const allEvents = (db.prepare('SELECT COUNT(*) AS n FROM staff_task_events').get() as { n: number }).n;
    erasure.eraseVisit(id, 'admin u_1', 'Patient asked for erasure');
    expect(count('SELECT COUNT(*) AS n FROM case_assignments WHERE encounter_id = ?')).toBe(0);
    expect(count('SELECT COUNT(*) AS n FROM staff_tasks WHERE encounter_id = ?')).toBe(0);
    expect((db.prepare('SELECT COUNT(*) AS n FROM staff_task_events').get() as { n: number }).n).toBe(allEvents - 1);
    db.close(); team.close(); tasks.close();
  });

  it('keeps a returning patient\'s account while they still have another visit', async () => {
    const first = await fullVisit();
    const second = await fullVisit();
    auth.linkVisitToPatient(second.id, first.account.username);
    expect(erasure.eraseVisit(first.id, 'admin u_1', 'Duplicate record')).toMatchObject({ removedPatientAccount: false });
    expect(auth.patientForVisit(second.id)).toBe(first.account.username);
    const { user } = auth.login(first.account.username, first.account.temporaryPassword!, 'c');
    expect(auth.patientVisits(user.id)).toEqual([second.id]);
  });

  it('lets only an admin erase, with a typed reason, and audits it', async () => {
    const { id } = await fullVisit();
    Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaErasure: erasure });
    auth.createUser({ username: 'admin', name: 'Asha Admin', role: 'admin', password: PASSWORD, mustChangePassword: false });
    auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
    const { POST: login } = await import('../../src/app/api/auth/login/route');
    const cookieFor = async (username: string) => (await login(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST',
      headers: { origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify({ username, password: PASSWORD }) }))).headers.get('set-cookie')!.split(';')[0];
    const { DELETE } = await import('../../src/app/api/admin/visits/[id]/route');
    const erase = (cookie: string, reason: unknown, visitId = id) => DELETE(new Request(`${ORIGIN}/api/admin/visits/${visitId}`, { method: 'DELETE',
      headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' }, body: JSON.stringify({ reason }) }), { params: Promise.resolve({ id: visitId }) });
    expect((await erase(await cookieFor('dr.meera'), 'Patient request')).status).toBe(403);
    const admin = await cookieFor('admin');
    expect((await erase(admin, 'no')).status).toBe(422);
    expect((await erase(admin, 'Patient request', 'SYN-OPD-missing')).status).toBe(404);
    const done = await erase(admin, 'Patient asked for erasure');
    expect(done.status).toBe(200);
    expect(await done.json()).toMatchObject({ visitId: id, erased: true });
    expect(auth.queryAudit({ visitId: id }).events.map(event => event.action)).toContain('visit.erased');
  });
});

describe('retention and housekeeping', () => {
  it('erases visits older than PAKKA_RETENTION_DAYS and abandoned drafts, and nothing when retention is not set', async () => {
    const { id } = await fullVisit();
    const later = new Date(Date.now() + 40 * 24 * 60 * 60 * 1000);
    expect(runHousekeeping(erasure, auth, later).visitsErased).toEqual([]); // no retention set: nothing automatic
    vi.stubEnv('PAKKA_RETENTION_DAYS', '30');
    expect(erasure.expiredVisits(30, new Date())).toEqual([]);
    const abandoned = registration.createSession({ language: 'en', draft: { fields: {}, error: null, warning: null } }, Date.now() - 31 * 60 * 1000);
    const report = runHousekeeping(erasure, auth, later);
    expect(report.visitsErased).toEqual([id]);
    expect(report.draftsRemoved).toBeGreaterThanOrEqual(1);
    expect(registration.getSession(abandoned.id)).toBeNull();
    expect(visits.get(id)).toBeNull();
    expect(auth.queryAudit({ visitId: id }).events[0]).toMatchObject({ action: 'visit.erased_by_retention', userId: null });
    vi.stubEnv('PAKKA_RETENTION_DAYS', 'forever');
    expect(() => runHousekeeping(erasure, auth)).toThrow(/whole number/);
  });
});

describe('real data mode', () => {
  it('lists everything still missing, so it cannot be switched on by accident', () => {
    const problems = realModeProblems({ PAKKA_DB_PATH: path }, Date.now() + Math.random());
    expect(problems.join('\n')).toMatch(/fictional demo content/);
    expect(problems.join('\n')).toMatch(/PAKKA_DATA_KEY/);
    expect(problems.join('\n')).toMatch(/PAKKA_RETENTION_DAYS/);
    expect(problems.join('\n')).toMatch(/PAKKA_COOKIE_SECURE/);
    expect(problems.join('\n')).toMatch(/consent text is not approved/);
    expect(problems.join('\n')).toMatch(/No active admin/);
  });
});
