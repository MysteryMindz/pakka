import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consentTexts } from '../../src/domain/consent';
import { parseVitals } from '../../src/domain/vitals';
import { AuthStore } from '../../src/server/auth-store';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';
import { VitalsService } from '../../src/server/vitals-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;
type Json = Record<string, any>;
let path: string;
let auth: AuthStore;
let registration: RegistrationService;
let visits: VisitService;
let vitals: VitalsService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-summary-${randomUUID()}.db`);
  auth = new AuthStore(path);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  vitals = new VitalsService(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaRegistrationService: registration, pakkaDemoService: visits, pakkaVitalsService: vitals });
  auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaVitalsService']) delete (globalThis as Global)[key];
  auth.close(); registration.close(); visits.close(); vitals.close();
  rmSync(path, { force: true });
});

async function login(username: string, password = PASSWORD) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}

function doctor(id: string, command: Record<string, unknown>) {
  visits.execute({ encounterId: id, expectedRevision: visits.get(id)!.encounter.revision, actionId: randomUUID(), actorRole: 'doctor',
    command: { ...command, actorRole: 'doctor' } as never });
}

describe('pre-visit summary for the doctor', () => {
  it('lists only what the record holds, with sources and flags, including a returning patient\'s earlier plan', async () => {
    const register = (problem: string) => registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
      answers: { name: 'Kamala Devi', age: '78', sex: 'female', mobile: '9841023456', location: 'Tambaram', problem, duration: '3 days' } }).encounterId;
    // Earlier visit with a published plan, then today's visit linked to the same patient account.
    const earlier = register('Cough');
    const [item] = visits.structureCarePlan(earlier, { actorRole: 'doctor', notesText: 'Cetirizine 10 mg once daily for 5 days', language: 'en' }).items;
    doctor(earlier, { type: 'propose', factId: item.factId, kind: item.kind, value: item.value, source: { kind: 'staff_turn', id: randomUUID(), exactText: item.exactText } });
    doctor(earlier, { type: 'confirm', factId: item.factId });
    visits.publishOutput(earlier, 'patient_playback', visits.get(earlier)!.encounter.revision, randomUUID(), 'doctor');
    const account = auth.createPatientForVisit(earlier, 'Kamala Devi');
    const today = register('Fever and breathlessness');
    auth.linkVisitToPatient(today, account.username);
    registration.recordConsent({ encounterId: today, version: consentTexts.en.version, language: 'en',
      recordedBy: { id: 'u_desk', name: 'Desk Anu', role: 'desk' }, assistance: { answeredBy: 'representative', representative: { name: 'Suresh Kumar', relation: 'child' } } });
    const words = 'BP 130/80, SpO2 88';
    vitals.save({ encounterId: today, exactText: words, readings: parseVitals(words, 78).readings, actionId: randomUUID(), age: 78, by: { name: 'Nurse Ravi', role: 'nurse' } });
    registration.createVitalsAlert({ encounterId: today, actionId: randomUUID(), text: 'Urgent vitals, tell the doctor now: SpO2 88 %.' });

    const { GET } = await import('../../src/app/api/visits/[id]/summary/route');
    const params = { params: Promise.resolve({ id: today }) };
    expect((await GET(new Request(`${ORIGIN}/api/visits/${today}/summary`), params)).status).toBe(401);
    const patient = await login(account.username, account.temporaryPassword!);
    expect((await GET(new Request(`${ORIGIN}/api/visits/${today}/summary`, { headers: { cookie: patient } }), params)).status).toBe(403);

    const cookie = await login('dr.meera');
    const summary = await (await GET(new Request(`${ORIGIN}/api/visits/${today}/summary`, { headers: { cookie } }), params)).json() as Json;
    expect(summary).toMatchObject({ compiled: 'record_only', notice: expect.stringContaining('no AI'), department: 'General Medicine' });
    expect(summary.lines.map((line: Json) => [line.source, line.flag, line.text])).toEqual([
      ['registration', null, 'Kamala Devi, 78 years, female'],
      ['registration', null, 'Complaint: Fever and breathlessness, for 3 days.'],
      ['registration', null, 'From: Tambaram.'],
      ['intake', 'attention', 'Answers given by Suresh Kumar (son or daughter), not the patient.'],
      ['intake', null, 'Registered with help from Desk Anu (desk).'],
      ['vitals', null, 'BP 130/80 mmHg (Within the usual adult range (under 140/90, top at least 90).), recorded by Nurse Ravi.'],
      ['vitals', 'urgent', expect.stringContaining('SpO2 88 %')],
      ['alert', 'urgent', 'Vitals alert (pending): Urgent vitals, tell the doctor now: SpO2 88 %.'],
      ['previous_visit', null, expect.stringContaining('Cough. Plan given: Take Cetirizine 10 mg once a day for five days.')],
    ]);
    expect(summary.previousVisits).toEqual([expect.objectContaining({ encounterId: earlier, planStatus: 'published' })]);
  }, 60_000);
});
