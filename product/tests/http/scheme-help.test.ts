import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../src/server/auth-store';
import { ContentStore } from '../../src/server/content-store';
import { Erasure } from '../../src/server/erasure';
import { RegistrationService } from '../../src/server/registration-service';
import { SchemeHelpService } from '../../src/server/scheme-help-service';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;
type Json = Record<string, any>;
let path: string;
let auth: AuthStore;
let content: ContentStore;
let registration: RegistrationService;
let visits: VisitService;
let schemes: SchemeHelpService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  vi.stubEnv('PAKKA_DATA_KEY', Buffer.alloc(32, 4).toString('base64'));
  path = join(tmpdir(), `pakka-schemes-${randomUUID()}.db`);
  auth = new AuthStore(path);
  content = new ContentStore(path);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  schemes = new SchemeHelpService(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaContentStore: content, pakkaRegistrationService: registration,
    pakkaDemoService: visits, pakkaSchemeHelp: schemes });
  auth.createUser({ username: 'desk.anu', name: 'Desk Anu', role: 'desk', password: PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaContentStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaSchemeHelp']) delete (globalThis as Global)[key];
  auth.close(); content.close(); registration.close(); visits.close(); schemes.close();
  rmSync(path, { force: true });
});

async function login(username: string, password = PASSWORD) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}
const post = (url: string, cookie: string, body: unknown) => new Request(`${ORIGIN}${url}`, { method: 'POST',
  headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const get = (url: string, cookie: string) => new Request(`${ORIGIN}${url}`, { headers: { cookie } });

describe('scheme help over HTTP (B8, S3–S7)', () => {
  it('the patient answers, sees "might apply" with reasons, the desk records the portal check, and the desk list follows', async () => {
    const routes = {
      read: (await import('../../src/app/api/visits/[id]/scheme-help/route')).GET,
      answer: (await import('../../src/app/api/visits/[id]/scheme-help/answers/route')).POST,
      check: (await import('../../src/app/api/visits/[id]/scheme-help/desk-check/route')).POST,
      list: (await import('../../src/app/api/scheme-help/route')).GET,
    };
    const id = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
      answers: { name: 'Kamala Devi', age: '74', sex: 'female', mobile: '9841023456', location: 'Ganjam, Odisha', problem: 'Fever', duration: '3 days' } }).encounterId;
    const other = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
      answers: { name: 'Arun Kumar', age: '40', sex: 'male', mobile: '9841023457', location: 'Tambaram', problem: 'Fever', duration: '1 day' } }).encounterId;
    const account = auth.createPatientForVisit(id, 'Kamala Devi');
    const patient = await login(account.username, account.temporaryPassword!);
    const desk = await login('desk.anu');
    const doctor = await login('dr.meera');
    const params = (visit = id) => ({ params: Promise.resolve({ id: visit }) });

    // Before answering: the questions, the state suggested from the registered place, nothing matched.
    const fresh = await (await routes.read(get(`/api/visits/${id}/scheme-help`, patient), params())).json() as Json;
    expect(fresh).toMatchObject({ status: 'not_started', suggestedState: 'OD', fictional: true, mightApply: [], answers: { visitType: 'opd', age70: 'yes' } });
    expect((await routes.read(get(`/api/visits/${other}/scheme-help`, patient), params(other))).status).toBe(403);

    // A patient cannot claim their own age or visit type.
    const sneaky = await routes.answer(post(`/api/visits/${id}/scheme-help/answers`, patient, { actionId: randomUUID(),
      answers: { ayushmanCard: 'no', rationCard: 'no', state: 'OD', visitType: 'admission' } }), params());
    expect(sneaky.status).toBe(422);
    const actionId = randomUUID();
    const answered = await (await routes.answer(post(`/api/visits/${id}/scheme-help/answers`, patient, { actionId,
      answers: { ayushmanCard: 'not_sure', rationCard: 'yes', state: 'OD' } }), params())).json() as Json;
    expect(answered.status).toBe('answered');
    // The sample state scheme (OD/TN, any visit) might apply; the national sample is for admissions, and age 74 matches it.
    expect(answered.mightApply.map((item: Json) => [item.schemeId, item.why.text])).toEqual([['sample-state-scheme', 'You said you have a ration card.']]);
    expect(answered.notForThisVisit.map((item: Json) => [item.schemeId, item.why.text])).toEqual([['sample-national-scheme', 'This scheme is for admissions, not OPD visits.']]);
    expect(JSON.stringify(answered)).not.toMatch(/\b(eligible|approved|covered|guaranteed)\b/i);
    expect(answered.desk).toMatchObject({ status: 'pending' });

    // The desk records what the portal showed; only desk or admin may.
    expect((await routes.check(post(`/api/visits/${id}/scheme-help/desk-check`, doctor, { outcome: 'found_on_portal', actionId: randomUUID() }), params())).status).toBe(403);
    expect((await routes.check(post(`/api/visits/${id}/scheme-help/desk-check`, desk, { outcome: 'approved', actionId: randomUUID() }), params())).status).toBe(422);
    const checked = await (await routes.check(post(`/api/visits/${id}/scheme-help/desk-check`, desk, { outcome: 'documents_needed',
      note: 'Bring the ration card original', actionId: randomUUID() }), params())).json() as Json;
    expect(checked.desk).toMatchObject({ status: 'checked', outcome: 'documents_needed', checkedBy: 'Desk Anu', note: 'Bring the ration card original' });
    expect((await routes.check(post(`/api/visits/${other}/scheme-help/desk-check`, desk, { outcome: 'not_checked', actionId: randomUUID() }), params(other))).status).toBe(409);

    // The desk list: pending vs checked; answering again needs a fresh check; a replay changes nothing.
    const list = async (status: string) => (await (routes.list(get(`/api/scheme-help?status=${status}`, desk))).json()) as Json;
    expect((await list('checked')).items).toMatchObject([{ encounterId: id, name: 'Kamala Devi', mightApply: ['sample-state-scheme'], askDesk: [] }]);
    expect(routes.list(get('/api/scheme-help', patient)).status).toBe(403);
    await routes.answer(post(`/api/visits/${id}/scheme-help/answers`, patient, { actionId, answers: { ayushmanCard: 'not_sure', rationCard: 'yes', state: 'OD' } }), params());
    expect((await list('checked')).items).toHaveLength(1); // the replayed action kept the check
    await routes.answer(post(`/api/visits/${id}/scheme-help/answers`, desk, { actionId: randomUUID(), answers: { ayushmanCard: 'yes', rationCard: 'yes', state: 'OD' } }), params());
    expect((await list('pending')).items).toMatchObject([{ encounterId: id, desk: { status: 'pending', outcome: null } }]);

    // The audit holds no answers; answers and notes are encrypted; erasure removes them.
    const events = auth.queryAudit({ visitId: id, limit: 200 }).events;
    expect(events.map(event => event.action)).toEqual(expect.arrayContaining(['scheme_help.answered', 'scheme_help.desk_checked']));
    expect(events.find(event => event.action === 'scheme_help.desk_checked')!.detail).toBe(JSON.stringify({ outcome: 'documents_needed' }));
    expect(JSON.stringify(events)).not.toMatch(/rationCard|ration card original/);
    expect(readFileSync(path).toString('latin1')).not.toContain('ration card original');
    const erasure = new Erasure(path);
    try { erasure.eraseVisit(id, 'admin u_1', 'test'); } finally { erasure.close(); }
    expect(schemes.get(id)).toBeNull();
  }, 60_000);

  it('an older database (content table for four kinds) is migrated and keeps its rows', () => {
    const old = join(tmpdir(), `pakka-old-content-${randomUUID()}.db`);
    const db = new DatabaseSync(old);
    db.exec(`CREATE TABLE content_versions (
      kind TEXT NOT NULL CHECK (kind IN ('hospital', 'departments', 'rooms', 'answers')), version INTEGER NOT NULL,
      status TEXT NOT NULL CHECK (status IN ('draft', 'published', 'archived')), data TEXT NOT NULL,
      created_by TEXT NOT NULL, created_by_name TEXT NOT NULL, created_at TEXT NOT NULL,
      updated_by TEXT NOT NULL, updated_by_name TEXT NOT NULL, updated_at TEXT NOT NULL,
      published_by TEXT, published_by_name TEXT, published_at TEXT, note TEXT, PRIMARY KEY (kind, version));
      INSERT INTO content_versions VALUES ('answers', 1, 'published', '[]', 'u', 'U', 't', 'u', 'U', 't', 'u', 'U', '2026-11-01T00:00:00.000Z', null);`);
    db.close();
    const store = new ContentStore(old);
    try {
      expect(store.published('answers')).toMatchObject({ version: 1, fictional: false });
      const draft = store.createDraft('schemes', 'empty', { id: 'u', name: 'U' });
      expect(draft.version).toBe(1);
    } finally { store.close(); rmSync(old, { force: true }); }
  });
});
