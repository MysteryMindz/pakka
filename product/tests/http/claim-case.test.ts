import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { AuthStore } from '../../src/server/auth-store';
import { ClaimCaseService } from '../../src/server/claim-case-service';
import { Erasure } from '../../src/server/erasure';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
const CASE = 'SYN-IPD-tracker';
type Global = Record<string, unknown>;
type Json = Record<string, any>;
let path: string;
let auth: AuthStore;
let visits: VisitService;
let cases: ClaimCaseService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  vi.stubEnv('PAKKA_DATA_KEY', Buffer.alloc(32, 3).toString('base64'));
  path = join(tmpdir(), `pakka-case-${randomUUID()}.db`);
  auth = new AuthStore(path);
  visits = new VisitService(path);
  cases = new ClaimCaseService(path);
  visits.create(createEncounter(CASE, 'inpatient'));
  visits.create(createEncounter('SYN-OPD-x', 'opd'));
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaDemoService: visits, pakkaClaimCases: cases });
  auth.createUser({ username: 'mitra.priya', name: 'Mitra Priya', role: 'desk', password: PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaDemoService', 'pakkaClaimCases']) delete (globalThis as Global)[key];
  auth.close(); visits.close(); cases.close();
  rmSync(path, { force: true });
});

async function login(username: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}
const post = (url: string, cookie: string, body: unknown) => new Request(`${ORIGIN}${url}`, { method: 'POST',
  headers: { cookie, origin: ORIGIN, 'content-type': 'application/json' }, body: JSON.stringify(body) });
const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();

describe('Ayushman desk case tracker over HTTP (B12, K1–K3)', () => {
  it('records portal steps by role, in order, with the illustrative reminder; withdraws; refuses real and OPD cases', async () => {
    const routes = {
      read: (await import('../../src/app/api/visits/[id]/claim-case/route')).GET,
      record: (await import('../../src/app/api/visits/[id]/claim-case/events/route')).POST,
      withdraw: (await import('../../src/app/api/visits/[id]/claim-case/events/[eventId]/withdraw/route')).POST,
    };
    const mitra = await login('mitra.priya');
    const nurse = await login('nurse.ravi');
    const params = (id = CASE) => ({ params: Promise.resolve({ id }) });
    const step = (cookie: string, body: Record<string, unknown>, id = CASE) =>
      routes.record(post(`/api/visits/${id}/claim-case/events`, cookie, { actionId: randomUUID(), ...body }), params(id));

    expect((await step(nurse, { kind: 'admitted', at: hoursAgo(200) })).status).toBe(201); // the ward records admission
    expect((await step(nurse, { kind: 'preauth_requested', at: hoursAgo(199), reference: 'PA-1' })).status).toBe(403); // portal steps are the desk's
    const missing = await step(mitra, { kind: 'preauth_requested', at: hoursAgo(199) });
    expect(await missing.json()).toMatchObject({ reason: 'refused', error: expect.stringContaining('portal reference') });
    const actionId = randomUUID();
    expect((await step(mitra, { kind: 'preauth_requested', at: hoursAgo(199), reference: 'PA-2026-0042', actionId })).status).toBe(201);
    expect((await step(mitra, { kind: 'preauth_requested', at: hoursAgo(199), reference: 'PA-2026-0042', actionId })).status).toBe(201); // replay
    await step(mitra, { kind: 'preauth_approved', at: hoursAgo(190), reference: 'PA-2026-0042' });
    const discharge = await (await step(nurse, { kind: 'discharged', at: hoursAgo(48) })).json() as Json;

    const view = await (await routes.read(new Request(`${ORIGIN}/api/visits/${CASE}/claim-case`, { headers: { cookie: mitra } }), params())).json() as Json;
    expect(view).toMatchObject({ status: 'discharged', rule: { claimTargetDays: 7, illustrative: true },
      countdown: { state: 'running', overdue: false, text: expect.stringMatching(/^4 days 23 hours left of the 7-day target/) } });
    expect(view.events.map((item: Json) => item.kind)).toEqual(['admitted', 'preauth_requested', 'preauth_approved', 'discharged']);
    expect(view.events[1]).toMatchObject({ reference: 'PA-2026-0042', recordedBy: { name: 'Mitra Priya', role: 'desk' }, label: 'Pre-authorisation requested on the portal' });
    expect(view.next.map((item: Json) => item.kind)).toEqual(['claim_submitted']);

    // A wrong discharge time is withdrawn with a reason and entered again; it stays in the list, crossed out.
    const withdrawn = await (await routes.withdraw(post(`/api/visits/${CASE}/claim-case/events/${discharge.event.id}/withdraw`, nurse, { reason: 'Wrong time entered' }),
      { params: Promise.resolve({ id: CASE, eventId: discharge.event.id }) })).json() as Json;
    expect(withdrawn.event.withdrawn).toMatchObject({ reason: 'Wrong time entered', by: { name: 'Nurse Ravi' } });
    expect(withdrawn.case.status).toBe('preauth_approved');
    await step(nurse, { kind: 'discharged', at: hoursAgo(24) });
    await step(mitra, { kind: 'claim_submitted', at: hoursAgo(1), reference: 'CL-77' });
    const final = await (await routes.read(new Request(`${ORIGIN}/api/visits/${CASE}/claim-case`, { headers: { cookie: nurse } }), params())).json() as Json;
    expect(final).toMatchObject({ status: 'claim_submitted', countdown: { state: 'submitted' } });
    expect(final.events).toHaveLength(6);

    // Real and outpatient cases are refused.
    expect(await (await step(mitra, { kind: 'admitted', at: hoursAgo(1) }, 'OPD-123')).json()).toMatchObject({ reason: 'synthetic_only' });
    expect(await (await step(mitra, { kind: 'admitted', at: hoursAgo(1) }, 'SYN-OPD-x')).json()).toMatchObject({ reason: 'not_inpatient' });

    // References are encrypted at rest; erasing the case removes its steps.
    expect(readFileSync(path).toString('latin1')).not.toContain('PA-2026-0042');
    const erasure = new Erasure(path);
    try { erasure.eraseVisit(CASE, 'admin u_1', 'test'); } finally { erasure.close(); }
    expect(cases.events(CASE)).toEqual([]);
  }, 60_000);
});
