import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../src/server/auth-store';
import { Erasure } from '../../src/server/erasure';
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
  vi.stubEnv('PAKKA_DATA_KEY', Buffer.alloc(32, 7).toString('base64'));
  path = join(tmpdir(), `pakka-vitals-${randomUUID()}.db`);
  auth = new AuthStore(path);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  vitals = new VitalsService(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaRegistrationService: registration, pakkaDemoService: visits, pakkaVitalsService: vitals });
  auth.createUser({ username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse', password: PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'desk.anu', name: 'Desk Anu', role: 'desk', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaVitalsService']) delete (globalThis as Global)[key];
  auth.close(); registration.close(); visits.close(); vitals.close();
  rmSync(path, { force: true });
});

async function login(username: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}

const register = (name: string, age: string) => registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
  answers: { name, age, sex: 'female', mobile: '9841023456', location: 'Tambaram', problem: 'Fever', duration: '2 days' } }).encounterId;
const post = (url: string, cookie: string, body: unknown) => new Request(`${ORIGIN}${url}`, { method: 'POST',
  headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) });

describe('nurse vitals over HTTP (B10, V2–V6)', () => {
  it('parses, saves only what the words say, shows the latest per kind, withdraws, flags the worklist and is erased', async () => {
    const routes = {
      parse: (await import('../../src/app/api/visits/[id]/vitals/parse/route')).POST,
      vitals: await import('../../src/app/api/visits/[id]/vitals/route'),
      withdraw: (await import('../../src/app/api/visits/[id]/vitals/[recordId]/withdraw/route')).POST,
      worklist: (await import('../../src/app/api/doctor/visits/route')).GET,
    };
    const id = register('Lakshmi Devi', '45');
    const params = { params: Promise.resolve({ id }) };
    const nurse = await login('nurse.ravi');
    const doctor = await login('dr.meera');
    const desk = await login('desk.anu');

    // V2: the desk may not record vitals; parsing writes nothing.
    expect((await routes.parse(post(`/api/visits/${id}/vitals/parse`, desk, { exactText: 'BP 120/80' }), params)).status).toBe(403);
    const words = 'BP 150 by 95, pulse 88, SpO2 88%, weight 62 kg';
    const parse = await (await routes.parse(post(`/api/visits/${id}/vitals/parse`, nurse, { exactText: words }), params)).json() as Json;
    expect(parse).toMatchObject({ rangeChecked: true, urgent: true, problems: [] });
    expect(vitals.records(id)).toEqual([]);

    // V3: refused while words have problems, or when the readings sent are not what the words say.
    const save = (body: Record<string, unknown>, cookie = nurse) => routes.vitals.POST(post(`/api/visits/${id}/vitals`, cookie, { actionId: randomUUID(), ...body }), params);
    const unclear = await save({ exactText: 'BP about 120/80', readings: [] });
    expect([unclear.status, (await unclear.json() as Json).reason]).toEqual([422, 'problems']);
    const tampered = parse.readings.map((reading: Json) => reading.kind === 'spo2' ? { ...reading, value: '98' } : reading);
    const changed = await save({ exactText: words, readings: tampered });
    expect([changed.status, (await changed.json() as Json).reason]).toEqual([409, 'readings_changed']);
    const actionId = randomUUID();
    const saved = await save({ exactText: words, readings: parse.readings, actionId });
    expect(saved.status).toBe(201);
    const first = await saved.json() as Json;
    expect(first.record).toMatchObject({ recordedBy: { name: 'Nurse Ravi', role: 'nurse' }, exactText: words, withdrawn: null });
    expect((await save({ exactText: words, readings: parse.readings, actionId })).status).toBe(201);
    expect(vitals.records(id)).toHaveLength(1); // same action, one record

    // Automation: the urgent SpO2 raised one alert for this visit, written by the server (a replay adds none).
    const alerts = registration.listSafetyAlerts().filter(alert => alert.encounterId === id);
    expect(alerts).toHaveLength(1);
    expect(alerts[0]).toMatchObject({ id: first.alertId, source: 'vitals', status: 'pending',
      exactText: 'Urgent vitals, tell the doctor now: SpO2 88 %. Recorded by Nurse Ravi.' });

    // A doctor adds a newer BP: latest takes the newest of each kind.
    const later = 'BP 130/85';
    const laterParse = await (await routes.parse(post(`/api/visits/${id}/vitals/parse`, doctor, { exactText: later }), params)).json() as Json;
    await save({ exactText: later, readings: laterParse.readings }, doctor);
    const read = async (cookie: string) => (await routes.vitals.GET(new Request(`${ORIGIN}/api/visits/${id}/vitals`, { headers: { cookie } }), params));
    const view = await (await read(doctor)).json() as Json;
    expect(view.latest.map((reading: Json) => [reading.kind, reading.value, reading.flag, reading.recordedBy.role])).toEqual([
      ['bp', '130/85', 'normal', 'doctor'], ['pulse', '88', 'normal', 'nurse'], ['spo2', '88', 'urgent', 'nurse'], ['weight', '62', null, 'nurse']]);
    expect(view).toMatchObject({ urgent: true, rangeChecked: true });
    expect(view.records).toHaveLength(2);
    expect((await read(desk)).status).toBe(403);

    // V6: the doctor's worklist shows the flag.
    const worklist = async () => (await (await routes.worklist(new Request(`${ORIGIN}/api/doctor/visits`, { headers: { cookie: doctor } }))).json()) as Json;
    expect((await worklist()).visits[0].vitals).toMatchObject({ flag: 'urgent' });

    // V5: withdrawing the first record drops its readings from latest; twice changes nothing.
    const withdraw = (reason: string) => routes.withdraw(post(`/api/visits/${id}/vitals/${first.record.id}/withdraw`, nurse, { reason, actionId: randomUUID() }),
      { params: Promise.resolve({ id, recordId: first.record.id }) });
    expect((await withdraw('no')).status).toBe(422);
    const withdrawn = await (await withdraw('Wrong patient')).json() as Json;
    expect(withdrawn.withdrawn).toMatchObject({ by: { name: 'Nurse Ravi' }, reason: 'Wrong patient' });
    expect((await (await withdraw('Again')).json() as Json).withdrawn.reason).toBe('Wrong patient');
    const after = await (await read(nurse)).json() as Json;
    expect(after.latest.map((reading: Json) => reading.kind)).toEqual(['bp']);
    expect(after.urgent).toBe(false);
    expect((await worklist()).visits[0].vitals).toMatchObject({ flag: 'normal' });

    // A child gets no adult range flags.
    const child = register('Ravi Kumar', '7');
    const childParse = await (await routes.parse(post(`/api/visits/${child}/vitals/parse`, nurse, { exactText: 'pulse 120' }), { params: Promise.resolve({ id: child }) })).json() as Json;
    expect(childParse).toMatchObject({ rangeChecked: false, readings: [{ flag: null }] });

    // Words and numbers are encrypted at rest and never in the audit.
    const file = readFileSync(path).toString('latin1');
    expect(file).not.toContain('SpO2 88');
    const events = auth.queryAudit({ visitId: id, limit: 500 }).events;
    expect(events.filter(event => event.action === 'vitals.saved').map(event => event.detail)).toEqual([
      JSON.stringify({ kinds: ['bp'] }), JSON.stringify({ kinds: ['bp', 'pulse', 'spo2', 'weight'] })]); // newest first
    expect(JSON.stringify(events)).not.toMatch(/SpO2|150 by 95|62 kg/);

    // Erasing the visit removes its vitals.
    const erasure = new Erasure(path);
    try { erasure.eraseVisit(id, 'admin u_1', 'test'); } finally { erasure.close(); }
    expect(vitals.records(id)).toEqual([]);
  }, 60_000); // real (scrypt) logins and a file database
});
