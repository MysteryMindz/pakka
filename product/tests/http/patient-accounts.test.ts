import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../src/server/auth-store';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const STAFF_PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;

let path: string;
let auth: AuthStore;
let registration: RegistrationService;
let visits: VisitService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  // One shared database file, as in the running app.
  path = join(tmpdir(), `pakka-patients-${randomUUID()}.db`);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  auth = new AuthStore(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaRegistrationService: registration, pakkaDemoService: visits });
  auth.createUser({ username: 'desk.anu', name: 'Desk Anu', role: 'desk', password: STAFF_PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: STAFF_PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService']) delete (globalThis as Global)[key];
  auth.close(); registration.close(); visits.close();
  rmSync(path, { force: true });
});

function request(url: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', origin: ORIGIN };
  if (init.cookie) headers.cookie = init.cookie;
  return new Request(`${ORIGIN}${url}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
}
const cookieOf = (response: Response) => response.headers.get('set-cookie')?.split(';')[0];
const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });

const answers = { name: 'Ramesh Nayak', age: '45', sex: 'male', mobile: '9841023456', location: 'Ganjam Odisha', problem: 'Fever', duration: '3 days' };

async function registerPatient(extra: Record<string, unknown> = {}) {
  const { POST } = await import('../../src/app/api/registration/route');
  const consent = { version: '2026-11-29', language: 'en', accepted: true };
  const response = await POST(request('/api/registration', { method: 'POST', body: { answers, actionId: randomUUID(), syntheticAcknowledged: true, consent, ...extra } }));
  return { response, body: await response.json() as { encounterId: string; token: string; patientAccount: { username: string; temporaryPassword: string | null; isNew: boolean } } };
}

async function login(username: string, password: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(request('/api/auth/login', { method: 'POST', body: { username, password } }));
  return { status: response.status, cookie: cookieOf(response), body: await response.json() };
}

describe('patients sign in with an ID and password', () => {
  it('gives every registration a patient ID and an 8-digit temporary password, shown once', async () => {
    const actionId = randomUUID();
    const first = await registerPatient({ actionId });
    expect(first.response.status).toBe(201);
    expect(first.body.patientAccount).toMatchObject({ username: expect.stringMatching(/^P-\d{7}$/), isNew: true });
    expect(first.body.patientAccount.temporaryPassword).toMatch(/^\d{4} \d{4}$/);
    expect(first.response.headers.get('set-cookie')).toBeNull(); // a kiosk is never signed in
    const replay = await registerPatient({ actionId });
    expect(replay.body.patientAccount).toEqual({ username: first.body.patientAccount.username, temporaryPassword: null, isNew: true });
  });

  it('lets the patient sign in, with or without the space, and see who they are and their visits', async () => {
    const { body } = await registerPatient();
    const typed = body.patientAccount.temporaryPassword!.replace(' ', '');
    const signed = await login(body.patientAccount.username.toLowerCase(), typed);
    expect(signed.status).toBe(200);
    expect(signed.body.user).toMatchObject({ role: 'patient', name: 'Ramesh Nayak', username: body.patientAccount.username, mustChangePassword: false });
    const me = await import('../../src/app/api/auth/me/route');
    const who = await me.GET(request('/api/auth/me', { cookie: signed.cookie })).json();
    expect(who.user).toMatchObject({ role: 'patient', visits: [{ encounterId: body.encounterId, token: body.token }] });
    expect((await login(body.patientAccount.username, body.patientAccount.temporaryPassword!)).status).toBe(200);
  });

  it('signs in straight away only when asked (own phone)', async () => {
    const { response, body } = await registerPatient({ signIn: true });
    const cookie = cookieOf(response);
    expect(cookie).toMatch(/^pakka_session=/);
    const visit = await import('../../src/app/api/visits/[id]/route');
    expect((await visit.GET(request(`/api/visits/${body.encounterId}`, { cookie }), params({ id: body.encounterId }))).status).toBe(200);
  });

  it('keeps a patient to their own visit and away from staff actions', async () => {
    const mine = await registerPatient();
    const theirs = await registerPatient();
    const { cookie } = await login(mine.body.patientAccount.username, mine.body.patientAccount.temporaryPassword!);
    const visit = await import('../../src/app/api/visits/[id]/route');
    const token = await import('../../src/app/api/queue/token/[id]/route');
    const plan = await import('../../src/app/api/visits/[id]/care-plan/route');
    const structure = await import('../../src/app/api/visits/[id]/care-plan/structure/route');
    const commands = await import('../../src/app/api/visits/[id]/commands/route');
    const own = mine.body.encounterId;
    const other = theirs.body.encounterId;
    expect((await visit.GET(request(`/api/visits/${own}`, { cookie }), params({ id: own }))).status).toBe(200);
    expect((await token.GET(request(`/api/queue/token/${own}`, { cookie }), params({ id: own }))).status).toBe(200);
    expect((await plan.GET(request(`/api/visits/${own}/care-plan?view=patient`, { cookie }), params({ id: own }))).status).toBe(200);
    expect((await visit.GET(request(`/api/visits/${other}`, { cookie }), params({ id: other }))).status).toBe(403);
    expect((await token.GET(request(`/api/queue/token/${other}`, { cookie }), params({ id: other }))).status).toBe(403);
    expect((await plan.GET(request(`/api/visits/${own}/care-plan?view=doctor`, { cookie }), params({ id: own }))).status).toBe(403);
    expect((await structure.POST(request(`/api/visits/${own}/care-plan/structure`, { method: 'POST', cookie,
      body: { actorRole: 'doctor', notesText: 'Cetirizine 10 mg once daily for 5 days', language: 'en' } }), params({ id: own }))).status).toBe(403);
    // A patient cannot pose as the doctor through the commands endpoint either.
    const asDoctor = { encounterId: own, expectedRevision: 0, actionId: randomUUID(), actorRole: 'doctor', command: { type: 'withdraw', factId: 'care-medicine-1', actorRole: 'doctor' } };
    expect((await commands.POST(request(`/api/visits/${own}/commands`, { method: 'POST', cookie, body: asDoctor }), params({ id: own }))).status).toBe(403);
    expect(auth.queryAudit({ visitId: other }).events.some(event => event.role === 'patient' && event.result === 'denied')).toBe(true);
  });

  it('lets the desk reset a forgotten password and link a returning patient; patients cannot', async () => {
    const first = await registerPatient();
    const second = await registerPatient();
    const reset = await import('../../src/app/api/patients/[username]/password/route');
    const link = await import('../../src/app/api/visits/[id]/patient-account/route');
    const patient = await login(first.body.patientAccount.username, first.body.patientAccount.temporaryPassword!);
    const username = first.body.patientAccount.username;
    expect((await reset.POST(request(`/api/patients/${username}/password`, { method: 'POST', cookie: patient.cookie }), params({ username }))).status).toBe(403);
    const desk = await login('desk.anu', STAFF_PASSWORD);
    const fresh = await (await reset.POST(request(`/api/patients/${username}/password`, { method: 'POST', cookie: desk.cookie }), params({ username }))).json();
    expect(fresh.patientAccount.temporaryPassword).toMatch(/^\d{4} \d{4}$/);
    const me = await import('../../src/app/api/auth/me/route');
    expect(me.GET(request('/api/auth/me', { cookie: patient.cookie })).status).toBe(401); // old session ended
    expect((await login(username, first.body.patientAccount.temporaryPassword!)).status).toBe(401);
    expect((await login(username, fresh.patientAccount.temporaryPassword)).status).toBe(200);

    // The second registration was the same person: link it to their existing ID.
    const id = second.body.encounterId;
    const linked = await link.POST(request(`/api/visits/${id}/patient-account`, { method: 'POST', cookie: desk.cookie, body: { username } }), params({ id }));
    expect(await linked.json()).toEqual({ patientAccount: { username, temporaryPassword: null, isNew: false } });
    expect(auth.patientVisits(auth.listUsers().length ? (await login(username, fresh.patientAccount.temporaryPassword)).body.user.id : '')).toEqual([id, first.body.encounterId]);
    // The unused account made for the second registration is gone.
    expect((await login(second.body.patientAccount.username, second.body.patientAccount.temporaryPassword!)).status).toBe(401);
  });

  it('lets patients change their own password (8+ characters), but never lists them as staff', async () => {
    const { body } = await registerPatient();
    const { cookie } = await login(body.patientAccount.username, body.patientAccount.temporaryPassword!);
    const password = await import('../../src/app/api/auth/password/route');
    const short = await password.POST(request('/api/auth/password', { method: 'POST', cookie, body: { currentPassword: body.patientAccount.temporaryPassword, newPassword: '1234567' } }));
    expect(short.status).toBe(422);
    const ok = await password.POST(request('/api/auth/password', { method: 'POST', cookie, body: { currentPassword: body.patientAccount.temporaryPassword, newPassword: 'mango tree 7' } }));
    expect(ok.status).toBe(204);
    expect((await login(body.patientAccount.username, 'mango tree 7')).status).toBe(200);
    expect(auth.listUsers().map(user => user.role)).not.toContain('patient');
  });
});

describe('older databases', () => {
  it('upgrades a role check that predates patient accounts without losing staff', () => {
    const file = join(tmpdir(), `pakka-old-${randomUUID()}.db`);
    const old = new DatabaseSync(file);
    old.exec(`CREATE TABLE staff_users (id TEXT PRIMARY KEY, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT NOT NULL,
      role TEXT NOT NULL CHECK (role IN ('doctor', 'nurse', 'desk', 'admin')), password_hash TEXT NOT NULL, must_change INTEGER NOT NULL,
      disabled INTEGER NOT NULL DEFAULT 0, created_at TEXT NOT NULL, last_login_at TEXT);
      INSERT INTO staff_users VALUES ('u_1', 'dr.old', 'Dr Old', 'doctor', 'x', 0, 0, '2026-11-29', NULL);`);
    old.close();
    const store = new AuthStore(file);
    try {
      expect(store.listUsers().map(user => user.username)).toEqual(['dr.old']);
      expect(store.createPatientForVisit('SYN-OPD-x', 'New Patient').username).toMatch(/^P-\d{7}$/);
    } finally {
      store.close();
      rmSync(file, { force: true });
    }
  });
});
