import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore, SESSION_IDLE_MS } from '../../src/server/auth-store';
import { LiveVersions } from '../../src/server/live';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;
let path: string;
let auth: AuthStore;
let registration: RegistrationService;
let visits: VisitService;
let live: LiveVersions;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  vi.stubEnv('PAKKA_LIVE_INTERVAL_MS', '25');
  path = join(tmpdir(), `pakka-live-${randomUUID()}.db`);
  auth = new AuthStore(path);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  live = new LiveVersions(path, 0);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaRegistrationService: registration, pakkaDemoService: visits, pakkaLiveVersions: live, pakkaLiveStreams: 0 });
  auth.createUser({ username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaLiveVersions', 'pakkaLiveStreams']) delete (globalThis as Global)[key];
  auth.close(); registration.close(); visits.close(); live.close();
  rmSync(path, { force: true });
});

async function login(username: string, password = PASSWORD) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}

/** Reads server-sent events from a response until `until` matches or the time runs out. */
async function readEvents(response: Response, until: (events: { event: string; data: any }[]) => boolean, ms = 3000) {
  const reader = response.body!.getReader();
  const decoder = new TextDecoder();
  const events: { event: string; data: any }[] = [];
  let buffer = '';
  const deadline = Date.now() + ms;
  while (Date.now() < deadline && !until(events)) {
    const chunk = await Promise.race([reader.read(), new Promise<null>(resolve => setTimeout(() => resolve(null), deadline - Date.now()))]);
    if (!chunk || chunk.done) break;
    buffer += decoder.decode(chunk.value, { stream: true });
    let end: number;
    while ((end = buffer.indexOf('\n\n')) !== -1) {
      const block = buffer.slice(0, end);
      buffer = buffer.slice(end + 2);
      const name = /^event: (.+)$/m.exec(block)?.[1];
      const data = /^data: (.+)$/m.exec(block)?.[1];
      if (name) events.push({ event: name, data: data ? JSON.parse(data) : null });
    }
  }
  return { events, reader };
}

const register = (name: string) => registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
  answers: { name, age: '45', sex: 'female', mobile: '9841023456', location: 'Tambaram', problem: 'Fever', duration: '2 days' } }).encounterId;

describe('live updates (L1–L2)', () => {
  it('versions change only when a topic\'s rows change', () => {
    const queue = live.version('queue');
    const content = live.version('content');
    const id = register('Lakshmi Devi');
    expect(live.version('queue')).not.toBe(queue);
    expect(live.version('content')).toBe(content);
    const visit = live.version(`visit:${id}`);
    registration.callNext({ departmentCode: 'GM', expectedRevision: 0, actionId: randomUUID() });
    expect(live.version(`visit:${id}`)).not.toBe(visit); // called: the patient's token screen must update
    const alerts = live.version('alerts');
    registration.createSafetyAlert({ exactText: 'chest pain', actionId: randomUUID(), encounterId: id });
    expect(live.version('alerts')).not.toBe(alerts);
  });

  it('refuses unknown topics and topics the login may not follow, before opening a stream', async () => {
    const { GET } = await import('../../src/app/api/events/route');
    const get = (topics: string, cookie?: string) => GET(new Request(`${ORIGIN}/api/events?topics=${topics}`, { headers: cookie ? { cookie } : {} }));
    expect(get('').status).toBe(422);
    expect(get('queue,payments').status).toBe(422);
    expect(get('alerts').status).toBe(401);
    const nurse = await login('nurse.ravi');
    expect(get('worklist', nurse).status).toBe(403);
    const id = register('Lakshmi Devi');
    const account = auth.createPatientForVisit(id, 'Lakshmi Devi');
    const patient = await login(account.username, account.temporaryPassword!);
    const other = register('Arun Kumar');
    expect(get(`visit:${other}`, patient).status).toBe(403);
    const own = get(`visit:${id}`, patient);
    expect(own.status).toBe(200);
    await own.body!.cancel();
  }, 30_000);

  it('streams ready, then a change when a token is called, with no data in the events', async () => {
    const { GET } = await import('../../src/app/api/events/route');
    const id = register('Lakshmi Devi');
    const nurse = await login('nurse.ravi');
    const controller = new AbortController();
    const response = GET(new Request(`${ORIGIN}/api/events?topics=queue,alerts,visit:${id}`, { headers: { cookie: nurse }, signal: controller.signal }));
    expect(response.headers.get('content-type')).toContain('text/event-stream');
    const first = await readEvents(response, events => events.some(item => item.event === 'ready'));
    expect(Object.keys(first.events[0].data.versions)).toEqual(['queue', 'alerts', `visit:${id}`]);
    first.reader.releaseLock();

    setTimeout(() => registration.callNext({ departmentCode: 'GM', expectedRevision: 0, actionId: randomUUID() }), 50);
    const { events } = await readEvents(response, items => new Set(items.filter(item => item.event === 'change').map(item => item.data.topic)).size >= 2);
    const changed = events.filter(item => item.event === 'change');
    expect(new Set(changed.map(item => item.data.topic))).toEqual(new Set(['queue', `visit:${id}`]));
    expect(JSON.stringify(events)).not.toContain('Lakshmi');
    expect(Object.keys(changed[0].data)).toEqual(['topic', 'version']);
    controller.abort();
  }, 30_000);

  it('ends with "expired" when the session ends, and watching does not keep an idle login alive', async () => {
    const { GET } = await import('../../src/app/api/events/route');
    const nurse = await login('nurse.ravi');
    const token = decodeURIComponent(nurse.split('=')[1]);
    const response = GET(new Request(`${ORIGIN}/api/events?topics=alerts`, { headers: { cookie: nurse } }));
    const ready = await readEvents(response, events => events.some(item => item.event === 'ready'));
    ready.reader.releaseLock();

    // Re-checks do not refresh the idle timer: the stored last-seen time stays where the login left it.
    const seen = () => (auth as unknown as { db: { prepare(sql: string): { get(): { t: number } } } }).db
      .prepare('SELECT MAX(last_seen_at) AS t FROM staff_sessions').get().t;
    const before = seen();
    await new Promise(resolve => setTimeout(resolve, 300));
    expect(seen()).toBe(before);
    expect('user' in auth.session(token, before + SESSION_IDLE_MS + 1, false)).toBe(false);

    const { POST } = await import('../../src/app/api/auth/logout/route');
    await POST(new Request(`${ORIGIN}/api/auth/logout`, { method: 'POST', headers: { cookie: nurse, origin: ORIGIN } }));
    const { events } = await readEvents(response, items => items.some(item => item.event === 'expired'));
    expect(events.map(item => item.event)).toContain('expired');
  }, 30_000);
});
