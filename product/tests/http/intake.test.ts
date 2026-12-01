import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { consentTexts } from '../../src/domain/consent';
import { parseAssistance } from '../../src/domain/intake';
import { AuthStore } from '../../src/server/auth-store';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;
type Json = Record<string, any>;
let path: string;
let auth: AuthStore;
let registration: RegistrationService;
let visits: VisitService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  vi.stubEnv('PAKKA_DATA_KEY', Buffer.alloc(32, 9).toString('base64'));
  path = join(tmpdir(), `pakka-intake-${randomUUID()}.db`);
  auth = new AuthStore(path);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaRegistrationService: registration, pakkaDemoService: visits });
  auth.createUser({ username: 'desk.anu', name: 'Desk Anu', role: 'desk', password: PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaRegistrationTurns']) delete (globalThis as Global)[key];
  auth.close(); registration.close(); visits.close();
  rmSync(path, { force: true });
});

async function login(username: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}

const consent = { version: consentTexts.en.version, language: 'en', accepted: true };
const answers = (name: string) => ({ name, age: '78', sex: 'female', mobile: '9841023456', location: 'Tambaram', problem: 'Fever', duration: '2 days' });
const register = async (body: Record<string, unknown>, cookie?: string) => {
  const { POST } = await import('../../src/app/api/registration/route');
  return POST(new Request(`${ORIGIN}/api/registration`, { method: 'POST',
    headers: { 'content-type': 'application/json', origin: ORIGIN, ...(cookie ? { cookie } : {}) },
    body: JSON.stringify({ actionId: randomUUID(), syntheticAcknowledged: true, consent, ...body }) }));
};

describe('assisted intake (B10, I1–I2)', () => {
  it('validates who answered', () => {
    expect(parseAssistance(undefined)).toEqual({ answeredBy: 'patient', representative: null });
    expect(parseAssistance({ answeredBy: 'representative', representative: { name: ' Suresh Kumar ', relation: 'child' } }))
      .toEqual({ answeredBy: 'representative', representative: { name: 'Suresh Kumar', relation: 'child' } });
    expect(() => parseAssistance({ answeredBy: 'representative', representative: { name: 'S', relation: 'child' } })).toThrow(/name/);
    expect(() => parseAssistance({ answeredBy: 'representative', representative: { name: 'Suresh', relation: 'boss' } })).toThrow(/relation/);
    expect(() => parseAssistance({ answeredBy: 'neighbour' })).toThrow(/answeredBy/);
  });

  it('records the helping staff from the login and the representative by name; never signs a patient in on a staff device', async () => {
    const desk = await login('desk.anu');
    const assisted = await register({ answers: answers('Kamala Devi'), signIn: true,
      assistance: { answeredBy: 'representative', representative: { name: 'Suresh Kumar', relation: 'child' } } }, desk);
    expect(assisted.status).toBe(201);
    expect(assisted.headers.get('set-cookie')).toBeNull(); // the desk stays signed in as the desk
    const receipt = await assisted.json() as Json;
    expect(receipt).toMatchObject({ signedIn: false, patientAccount: { temporaryPassword: expect.any(String) },
      intake: { assistedBy: { name: 'Desk Anu', role: 'desk' }, answeredBy: 'representative', representative: { name: 'Suresh Kumar', relation: 'child' } } });

    // Self-service on the patient's own phone: no helper, and the patient is signed in.
    const own = await register({ answers: answers('Lakshmi Devi'), signIn: true });
    expect(own.headers.get('set-cookie')).toContain('pakka_session=');
    expect(await own.json()).toMatchObject({ signedIn: true, intake: { assistedBy: null, answeredBy: 'patient', representative: null } });

    // A request cannot name its own helper or a bad representative.
    expect((await register({ answers: answers('Meena R'), assistance: { answeredBy: 'representative', representative: { name: 'X', relation: 'child' } } })).status).toBe(422);

    // The doctor sees it on the worklist; the representative's name is encrypted at rest.
    const { GET } = await import('../../src/app/api/doctor/visits/route');
    const doctor = await login('dr.meera');
    const rows = (await (await GET(new Request(`${ORIGIN}/api/doctor/visits`, { headers: { cookie: doctor } }))).json() as Json).visits as Json[];
    expect(rows.find(row => row.encounterId === receipt.encounterId)!.intake).toMatchObject({ answeredBy: 'representative', assistedBy: { role: 'desk' } });
    expect(readFileSync(path).toString('latin1')).not.toContain('Suresh Kumar');
  }, 60_000); // real (scrypt) logins and a file database

  it('takes assistance on the opening voice turn only, and keeps it through to the visit', async () => {
    const { POST: turn } = await import('../../src/app/api/registration/turn/route');
    const desk = await login('desk.anu');
    const send = (body: Record<string, unknown>) => turn(new Request(`${ORIGIN}/api/registration/turn`, { method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, cookie: desk }, body: JSON.stringify({ language: 'en', field: null, sttLanguage: null, actionId: randomUUID(), ...body }) }));
    let view = await (await send({ sessionId: null, exactText: '', consent,
      assistance: { answeredBy: 'representative', representative: { name: 'Priya Nair', relation: 'caregiver' } } })).json() as Json;
    expect((await send({ sessionId: view.sessionId, exactText: 'Kamala Devi', assistance: { answeredBy: 'patient' } })).status).toBe(422);
    for (const exactText of ['Kamala Devi', '78', 'female', '9841023456', 'Tambaram', 'Fever', '3 days']) {
      view = await (await send({ sessionId: view.sessionId, exactText })).json() as Json;
    }
    const done = await register({ sessionId: view.sessionId }, desk);
    expect(await done.json()).toMatchObject({ intake: { assistedBy: { name: 'Desk Anu', role: 'desk' }, representative: { name: 'Priya Nair', relation: 'caregiver' } } });
  }, 60_000);
});
