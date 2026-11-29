import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { StructuredItemView } from '../../src/domain/care-plan-view';
import { AuthStore } from '../../src/server/auth-store';
import { ContentStore } from '../../src/server/content-store';
import { Erasure } from '../../src/server/erasure';
import { GuideService } from '../../src/server/guide-service';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
const NOTES = 'CBC and chest x-ray today. Paracetamol 650 mg one tablet three times a day after food for 3 days. Review after 5 days in Room 14.';
type Global = Record<string, unknown>;
type Json = Record<string, any>;
let path: string;
let auth: AuthStore;
let content: ContentStore;
let registration: RegistrationService;
let visits: VisitService;
let guides: GuideService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-guide-${randomUUID()}.db`);
  auth = new AuthStore(path);
  content = new ContentStore(path);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  guides = new GuideService(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaContentStore: content, pakkaRegistrationService: registration,
    pakkaDemoService: visits, pakkaGuideService: guides });
  auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaContentStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaGuideService']) delete (globalThis as Global)[key];
  auth.close(); content.close(); registration.close(); visits.close(); guides.close();
  rmSync(path, { force: true });
});

async function login(username: string, password: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }) }));
  expect(response.status).toBe(200);
  return response.headers.get('set-cookie')!.split(';')[0];
}

function doctor(id: string, command: Record<string, unknown>) {
  visits.execute({ encounterId: id, expectedRevision: visits.get(id)!.encounter.revision, actionId: randomUUID(), actorRole: 'doctor',
    command: { ...command, actorRole: 'doctor' } as never });
}

function publishPlan(id: string, notes = NOTES): StructuredItemView[] {
  const { items } = visits.structureCarePlan(id, { actorRole: 'doctor', notesText: notes, language: 'en' });
  for (const item of items) doctor(id, { type: 'propose', factId: item.factId, kind: item.kind, value: item.value, source: { kind: 'staff_turn', id: randomUUID(), exactText: item.exactText } });
  for (const item of items) doctor(id, { type: 'confirm', factId: item.factId });
  visits.publishOutput(id, 'patient_playback', visits.get(id)!.encounter.revision, randomUUID(), 'doctor');
  return items;
}

async function routes() {
  return {
    guide: (await import('../../src/app/api/visits/[id]/guide/route')).GET,
    done: (await import('../../src/app/api/visits/[id]/guide/steps/[stepId]/done/route')).POST,
    say: (await import('../../src/app/api/visits/[id]/guide/say/route')).POST,
  };
}

const get = (url: string, cookie?: string) => new Request(`${ORIGIN}${url}`, { headers: cookie ? { cookie } : {} });
const post = (url: string, cookie: string, body: unknown) => new Request(`${ORIGIN}${url}`, { method: 'POST',
  headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('hospital guide over HTTP (B4, G2–G6)', () => {
  it('walks the patient through the published plan by button and by voice, and restarts when the doctor republishes', async () => {
    const api = await routes();
    const receipt = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
      answers: { name: 'Lakshmi Devi', age: '45', sex: 'female', mobile: '9841023456', location: 'Tambaram', problem: 'Fever', duration: '2 days' } });
    const id = receipt.encounterId;
    const account = auth.createPatientForVisit(id, 'Lakshmi Devi');
    const patient = await login(account.username, account.temporaryPassword!);
    const params = () => ({ params: Promise.resolve({ id }) });
    const stepParams = (stepId: string) => ({ params: Promise.resolve({ id, stepId }) });

    // Nothing until the doctor publishes.
    expect((await api.guide(get(`/api/visits/${id}/guide`), params())).status).toBe(401);
    const before = await (await api.guide(get(`/api/visits/${id}/guide`, patient), params())).json() as Json;
    expect(before).toMatchObject({ status: 'not_published', steps: [], planRevision: null, message: { text: expect.stringContaining('not published') } });

    publishPlan(id);
    const guide = await (await api.guide(get(`/api/visits/${id}/guide`, patient), params())).json() as Json;
    expect(guide).toMatchObject({ status: 'ready', fictional: true, current: 'test-lab' });
    expect(guide.steps.map((step: Json) => step.id)).toEqual(['test-lab', 'test-xray', 'pharmacy', 'followup']);
    const revision = guide.planRevision as number;

    // Another patient's visit stays closed.
    const other = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
      answers: { name: 'Arun Kumar', age: '50', sex: 'male', mobile: '9841023457', location: 'Tambaram', problem: 'Fever', duration: '1 day' } });
    expect((await api.guide(get(`/api/visits/${other.encounterId}/guide`, patient), { params: Promise.resolve({ id: other.encounterId }) })).status).toBe(403);

    // A button press; the same action again changes nothing.
    const actionId = randomUUID();
    const press = () => api.done(post(`/api/visits/${id}/guide/steps/test-lab/done`, patient, { planRevision: revision, actionId }), stepParams('test-lab'));
    const pressed = await (await press()).json() as Json;
    expect(pressed).toMatchObject({ current: 'test-xray' });
    expect(pressed.steps[0]).toMatchObject({ done: true });
    expect((await press()).status).toBe(200);
    expect((await api.done(post(`/api/visits/${id}/guide/steps/nope/done`, patient, { planRevision: revision, actionId: randomUUID() }), stepParams('nope'))).status).toBe(404);
    const old = await api.done(post(`/api/visits/${id}/guide/steps/pharmacy/done`, patient, { planRevision: revision - 1, actionId: randomUUID() }), stepParams('pharmacy'));
    expect([old.status, (await old.json() as Json).reason]).toEqual([409, 'plan_changed']);

    // By voice, in Hindi: "where now?" repeats the current step; "done" moves on.
    const say = (exactText: string, extra: Record<string, unknown> = {}) =>
      api.say(post(`/api/visits/${id}/guide/say`, patient, { exactText, language: 'hi', planRevision: revision, actionId: randomUUID(), ...extra }), params());
    const where = await (await say('अब कहाँ जाना है?')).json() as Json;
    expect(where).toMatchObject({ intent: 'where_now', doneStep: null, reply: { language: 'hi', draft: true, text: expect.stringContaining('chest x-ray') } });
    const doneAction = randomUUID();
    const done = await (await say('हो गया', { actionId: doneAction })).json() as Json;
    expect(done).toMatchObject({ intent: 'done', doneStep: 'test-xray', guide: { current: 'pharmacy' } });
    const again = await (await say('हो गया', { actionId: doneAction })).json() as Json;
    expect(again).toMatchObject({ doneStep: 'test-xray', guide: { current: 'pharmacy' } }); // a repeated request is not a second "done"
    expect(await (await say('नमस्ते')).json()).toMatchObject({ intent: 'unknown', guide: { current: 'pharmacy' } });

    // A danger phrase reaches a nurse with this visit, whatever the plan state.
    const danger = await (await say('मेरे सीने में दर्द है', { planRevision: 999 })).json() as Json;
    expect(danger).toMatchObject({ intent: 'danger', alertId: expect.any(String), guide: { current: 'pharmacy' } });
    expect(registration.listSafetyAlerts()[0]).toMatchObject({ id: danger.alertId, encounterId: id, exactText: 'मेरे सीने में दर्द है' });

    // A doctor correction makes the plan stale: no steps at all, and writes are refused.
    const medicine = visits.get(id)!.encounter.facts.find(fact => fact.kind === 'care_medicine')!;
    const [corrected] = visits.structureCarePlan(id, { actorRole: 'doctor', notesText: 'Paracetamol 650 mg one tablet twice a day after food for 3 days', language: 'en' }).items;
    doctor(id, { type: 'correct', factId: medicine.id, value: corrected.value, source: { kind: 'staff_turn', id: randomUUID(), exactText: corrected.exactText } });
    const stale = await (await api.guide(get(`/api/visits/${id}/guide`, patient), params())).json() as Json;
    expect(stale).toMatchObject({ status: 'stale', steps: [], planRevision: null });
    expect((await say('हो गया')).status).toBe(409);

    // Republished: a new revision, and the steps start again.
    doctor(id, { type: 'confirm', factId: medicine.id });
    visits.publishOutput(id, 'patient_playback', visits.get(id)!.encounter.revision, randomUUID(), 'doctor');
    const fresh = await (await api.guide(get(`/api/visits/${id}/guide?lang=en`, patient), params())).json() as Json;
    expect(fresh.planRevision).toBeGreaterThan(revision);
    expect(fresh).toMatchObject({ status: 'ready', current: 'test-lab' });
    expect(fresh.steps.every((step: Json) => !step.done)).toBe(true);

    // Doctors read the guide but do not move it; the audit has the step, never the patient's words.
    const doctorCookie = await login('dr.meera', PASSWORD);
    expect((await api.guide(get(`/api/visits/${id}/guide`, doctorCookie), params())).status).toBe(200);
    expect((await api.done(post(`/api/visits/${id}/guide/steps/test-lab/done`, doctorCookie, { planRevision: fresh.planRevision, actionId: randomUUID() }), stepParams('test-lab'))).status).toBe(403);
    const events = auth.queryAudit({ visitId: id, limit: 500 }).events;
    expect(events.find(event => event.action === 'guide.step_done')?.detail).toBe(JSON.stringify({ stepId: 'test-lab', planRevision: revision }));
    expect(events.filter(event => event.action === 'guide.say').map(event => JSON.parse(event.detail!).intent)).toEqual(expect.arrayContaining(['danger', 'unknown', 'done', 'where_now']));
    expect(JSON.stringify(events)).not.toContain('सीने');

    // Erasure removes the guide progress and the visit's alerts.
    const erasure = new Erasure(path);
    try { erasure.eraseVisit(id, 'admin u_1', 'test'); } finally { erasure.close(); }
    expect(registration.listSafetyAlerts().some(alert => alert.encounterId === id)).toBe(false);
    expect(guides.stepForAction(id, actionId)).toBeNull();
  }, 60_000); // real (scrypt) logins and a file database
});
