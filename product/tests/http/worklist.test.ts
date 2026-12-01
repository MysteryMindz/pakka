import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../src/server/auth-store';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;
let path: string;
let auth: AuthStore;
let registration: RegistrationService;
let visits: VisitService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-worklist-${randomUUID()}.db`);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  auth = new AuthStore(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaRegistrationService: registration, pakkaDemoService: visits });
  auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService']) delete (globalThis as Global)[key];
  auth.close(); registration.close(); visits.close();
  rmSync(path, { force: true });
});

async function cookieFor(username: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}

function register(name: string, problem: string) {
  return registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
    answers: { name, age: '45', sex: 'female', mobile: '9841023456', location: 'Tambaram', problem, duration: '2 days' } });
}

function doctor(id: string, command: Record<string, unknown>) {
  visits.execute({ encounterId: id, expectedRevision: visits.get(id)!.encounter.revision, actionId: randomUUID(), actorRole: 'doctor',
    command: { ...command, actorRole: 'doctor' } as never });
}

describe('doctor worklist (A9a)', () => {
  it('lists today\'s visits in queue order with their status and care-plan state, doctors only', async () => {
    const first = register('Lakshmi Devi', 'Fever and cough');
    const second = register('Arun Kumar', 'Fever');
    const third = register('Meena R', 'Rash on arms');
    // First patient: seen (plan published). Second: called. Third: a draft plan only.
    const [item] = visits.structureCarePlan(first.encounterId, { actorRole: 'doctor', notesText: 'Cetirizine 10 mg once daily for 5 days', language: 'en' }).items;
    doctor(first.encounterId, { type: 'propose', factId: item.factId, kind: item.kind, value: item.value, source: { kind: 'staff_turn', id: randomUUID(), exactText: item.exactText } });
    doctor(first.encounterId, { type: 'confirm', factId: item.factId });
    visits.publishOutput(first.encounterId, 'patient_playback', visits.get(first.encounterId)!.encounter.revision, randomUUID(), 'doctor');
    registration.callNext({ departmentCode: 'GM', expectedRevision: 0, actionId: randomUUID() });
    registration.callNext({ departmentCode: 'GM', expectedRevision: 1, actionId: randomUUID() });
    const [draft] = visits.structureCarePlan(third.encounterId, { actorRole: 'doctor', notesText: 'CBC test', language: 'en' }).items;
    doctor(third.encounterId, { type: 'propose', factId: draft.factId, kind: draft.kind, value: draft.value, source: { kind: 'staff_turn', id: randomUUID(), exactText: draft.exactText } });

    const { GET } = await import('../../src/app/api/doctor/visits/route');
    const nurse = await cookieFor('nurse.ravi');
    expect((await GET(new Request(`${ORIGIN}/api/doctor/visits`, { headers: { cookie: nurse } }))).status).toBe(403);
    expect((await GET(new Request(`${ORIGIN}/api/doctor/visits`))).status).toBe(401);

    const cookie = await cookieFor('dr.meera');
    const body = await (await GET(new Request(`${ORIGIN}/api/doctor/visits`, { headers: { cookie } }))).json() as { visits: Record<string, unknown>[] };
    expect(body.visits.map(row => [row.name, row.token, row.status, row.carePlan])).toEqual([
      ['Lakshmi Devi', first.token, 'seen', 'published'],
      ['Arun Kumar', second.token, 'called', 'none'],
      ['Meena R', third.token, 'waiting', 'draft'],
    ]);
    expect(body.visits[2]).toMatchObject({ problem: 'Rash on arms', department: 'Dermatology', age: '45', sex: 'female' });
    expect(auth.queryAudit({}).events[0]).toMatchObject({ action: 'worklist.read', role: 'doctor', result: 'allowed' });
    expect((await GET(new Request(`${ORIGIN}/api/doctor/visits?day=yesterday`, { headers: { cookie } }))).status).toBe(422);
    const empty = await (await GET(new Request(`${ORIGIN}/api/doctor/visits?day=2020-01-01`, { headers: { cookie } }))).json();
    expect(empty.visits).toEqual([]);
  }, 30_000); // several real (scrypt) logins and a file database
});
