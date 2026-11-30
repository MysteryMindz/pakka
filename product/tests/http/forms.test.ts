import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { AuthStore } from '../../src/server/auth-store';
import { FormStore } from '../../src/server/form-store';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const STAFF_PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;

let path: string;
let auth: AuthStore;
let registration: RegistrationService;
let visits: VisitService;
let forms: FormStore;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('GROQ_API_KEY', '');
  path = join(tmpdir(), `pakka-form-http-${randomUUID()}.db`);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  auth = new AuthStore(path);
  forms = new FormStore(path);
  for (const id of ['SYN-IPD-002', 'SYN-IPD-003']) visits.create(createEncounter(id, 'inpatient'));
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaRegistrationService: registration, pakkaDemoService: visits, pakkaFormStore: forms, pakkaAi: null });
  for (const [username, role] of [['nurse.ravi', 'nurse'], ['admin.asha', 'admin'], ['desk.anu', 'desk']] as const) {
    auth.createUser({ username, name: username, role, password: STAFF_PASSWORD, mustChangePassword: false });
  }
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaFormStore', 'pakkaAi']) delete (globalThis as Global)[key];
  auth.close(); registration.close(); visits.close(); forms.close();
  rmSync(path, { force: true });
});

function request(url: string, init: { method?: string; body?: unknown; cookie?: string } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json', origin: ORIGIN };
  if (init.cookie) headers.cookie = init.cookie;
  return new Request(`${ORIGIN}${url}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
}
const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });

async function login(username: string, password: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(request('/api/auth/login', { method: 'POST', body: { username, password } }));
  expect(response.status).toBe(200);
  return response.headers.get('set-cookie')!.split(';')[0];
}
async function patientFor(visit: string) {
  const account = auth.createPatientForVisit(visit, 'Sunita Rao');
  return login(account.username, account.temporaryPassword!);
}

async function turn(cookie: string, visit: string, body: Record<string, unknown>) {
  const { POST } = await import('../../src/app/api/visits/[id]/forms/[formId]/turn/route');
  const response = await POST(request(`/api/visits/${visit}/forms/admission/turn`, { method: 'POST', cookie, body: { language: 'en', actionId: randomUUID(), ...body } }),
    params({ id: visit, formId: 'admission' }));
  return { status: response.status, body: await response.json() as Record<string, unknown> };
}
async function act(cookie: string, visit: string, body: Record<string, unknown>) {
  const { POST } = await import('../../src/app/api/visits/[id]/forms/[formId]/route');
  const response = await POST(request(`/api/visits/${visit}/forms/admission`, { method: 'POST', cookie, body }), params({ id: visit, formId: 'admission' }));
  return { status: response.status, body: await response.json() as { status: string; record: { revision: number; consent: unknown } | null; error?: string } };
}
async function read(cookie: string, visit: string) {
  const { GET } = await import('../../src/app/api/visits/[id]/forms/[formId]/route');
  const response = await GET(request(`/api/visits/${visit}/forms/admission`, { cookie }), params({ id: visit, formId: 'admission' }));
  return { status: response.status, body: await response.json() as { status: string } };
}

describe('admission form API', () => {
  it('lets the patient fill their own form and nobody else\'s, and lets an admin read but not fill', async () => {
    const patient = await patientFor('SYN-IPD-002');
    expect((await read(patient, 'SYN-IPD-002')).body.status).toBe('not_started');
    expect((await read(patient, 'SYN-IPD-003')).status).toBe(403);
    expect((await turn(patient, 'SYN-IPD-003', { sectionId: 'contact', exactText: 'My son Arjun' })).status).toBe(403);
    const admin = await login('admin.asha', STAFF_PASSWORD);
    expect((await read(admin, 'SYN-IPD-002')).status).toBe(200);
    expect((await act(admin, 'SYN-IPD-002', { action: 'reviewed', expectedRevision: 0 })).status).toBe(403);
  });

  it('only offers the admission form for an inpatient case that exists', async () => {
    const nurse = await login('nurse.ravi', STAFF_PASSWORD);
    expect((await read(nurse, 'SYN-IPD-404')).status).toBe(404);
    expect((await read(nurse, 'SYN-OPD-20261130-001')).status).toBe(404);
  });

  it('proposes answers from one sentence without saving anything', async () => {
    const nurse = await login('nurse.ravi', STAFF_PASSWORD);
    const result = await turn(nurse, 'SYN-IPD-002', { sectionId: 'contact', exactText: 'My son Arjun. His number is 98410 23456.' });
    expect(result.status).toBe(200);
    expect(result.body).toMatchObject({ extractor: 'rules', warning: null });
    expect((result.body.proposals as { fieldId: string; value: string }[]).map(item => [item.fieldId, item.value]))
      .toEqual([['kin_name', 'Arjun'], ['kin_relationship', 'son'], ['kin_phone', '9841023456']]);
    expect(forms.current('SYN-IPD-002', 'admission')).toBeNull();
  });

  it('stops on a danger phrase and raises a nurse alert for this visit', async () => {
    const patient = await patientFor('SYN-IPD-002');
    const result = await turn(patient, 'SYN-IPD-002', { sectionId: 'health', exactText: 'I have severe chest pain right now' });
    expect(result.body.proposals).toEqual([]);
    expect((result.body.warning as { message: string; alertId: string }).alertId).toBeTruthy();
    expect(registration.listSafetyAlerts().some(alert => alert.exactText === 'I have severe chest pain right now')).toBe(true);
  });

  it('saves a section, refuses an unsupported answer, and records consent and a witness', async () => {
    const patient = await patientFor('SYN-IPD-002');
    const answer = (value: string | null, exactText: string, extra: Record<string, unknown> = {}) =>
      ({ status: value === null ? 'not_known' : 'answered', value, exactText, sourceWords: exactText, language: 'en', source: 'voice', ...extra });
    const contact = 'My son Arjun. His number is 98410 23456.';
    const bad = await act(patient, 'SYN-IPD-002', { action: 'save_section', expectedRevision: 0, sectionId: 'contact',
      answers: { kin_name: answer('Arjun', contact), kin_relationship: answer('wife', contact), kin_phone: answer('9841023456', contact) } });
    expect(bad.status).toBe(422);
    const all: Record<string, Record<string, unknown>> = {
      about: { name: answer('Sunita Rao', 'My name is Sunita Rao'), age: answer('58', '58'), sex: answer('female', 'female'), mobile: answer('9840011223', '98400 11223') },
      contact: { kin_name: answer('Arjun', contact), kin_relationship: answer('son', contact), kin_phone: answer('9841023456', contact) },
      health: { medicines: answer('Metformin', 'I take metformin for sugar.'), allergies: answer(null, "I don't know") },
      scheme: { ayushman_card: answer('no', 'No') },
    };
    let revision = 0;
    for (const [sectionId, answers] of Object.entries(all)) {
      const saved = await act(patient, 'SYN-IPD-002', { action: 'save_section', expectedRevision: revision, sectionId, answers });
      expect(saved.status).toBe(200);
      revision = saved.body.record!.revision;
    }
    expect((await act(patient, 'SYN-IPD-002', { action: 'save_section', expectedRevision: 1, sectionId: 'scheme', answers: all.scheme })).status).toBe(409);
    revision = (await act(patient, 'SYN-IPD-002', { action: 'reviewed', expectedRevision: revision })).body.record!.revision;
    const consent = await act(patient, 'SYN-IPD-002', { action: 'consent', expectedRevision: revision, words: 'Yes, I agree', language: 'en', consenter: 'patient' });
    expect(consent.body.status).toBe('awaiting_witness');
    const desk = await login('desk.anu', STAFF_PASSWORD);
    const witnessed = await act(desk, 'SYN-IPD-002', { action: 'witness', expectedRevision: consent.body.record!.revision });
    expect(witnessed.body.status).toBe('complete');
    expect(auth.queryAudit({ visitId: 'SYN-IPD-002' }).events.some(event => event.action === 'form.witness' && event.result === 'allowed')).toBe(true);
  });
});
