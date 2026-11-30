import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../src/server/auth-store';
import { VisitService } from '../../src/server/visit-service';
import { createEncounter } from '../../src/domain/model';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;

let store: AuthStore;
let visits: VisitService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  store = new AuthStore(':memory:');
  visits = new VisitService(':memory:');
  visits.create(createEncounter('SYN-OPD-auth', 'opd'));
  (globalThis as Global).pakkaAuthStore = store;
  (globalThis as Global).pakkaDemoService = visits;
  store.createUser({ username: 'admin', name: 'Asha Admin', role: 'admin', password: PASSWORD, mustChangePassword: false });
  store.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
  store.createUser({ username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  delete (globalThis as Global).pakkaAuthStore;
  delete (globalThis as Global).pakkaDemoService;
  store.close();
  visits.close();
});

function request(path: string, init: { method?: string; body?: unknown; cookie?: string; origin?: string | null } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (init.cookie) headers.cookie = init.cookie;
  if (init.origin !== null) headers.origin = init.origin ?? ORIGIN;
  return new Request(`${ORIGIN}${path}`, { method: init.method ?? 'GET', headers, body: init.body === undefined ? undefined : JSON.stringify(init.body) });
}

async function login(username: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(request('/api/auth/login', { method: 'POST', body: { username, password: PASSWORD } }));
  return response.headers.get('set-cookie')!.split(';')[0];
}

const params = (id: string) => ({ params: Promise.resolve({ id }) });

describe('staff login endpoints', () => {
  it('sets an HttpOnly, SameSite=Strict session cookie and never returns the token in the body', async () => {
    const { POST } = await import('../../src/app/api/auth/login/route');
    const response = await POST(request('/api/auth/login', { method: 'POST', body: { username: 'dr.meera', password: PASSWORD } }));
    expect(response.status).toBe(200);
    const cookie = response.headers.get('set-cookie')!;
    expect(cookie).toMatch(/^pakka_session=[A-Za-z0-9_-]+; Path=\/; HttpOnly; SameSite=Strict; Max-Age=28800$/);
    const body = await response.json();
    expect(body).toEqual({ user: { id: expect.any(String), username: 'dr.meera', name: 'Dr Meera', role: 'doctor', mustChangePassword: false } });
    expect(JSON.stringify(body)).not.toContain(cookie.split(';')[0].split('=')[1]);
  });

  it('refuses cross-site logins and gives one message for any wrong login', async () => {
    const { POST } = await import('../../src/app/api/auth/login/route');
    expect((await POST(request('/api/auth/login', { method: 'POST', body: { username: 'dr.meera', password: PASSWORD }, origin: 'https://evil.example' }))).status).toBe(403);
    const wrong = await POST(request('/api/auth/login', { method: 'POST', body: { username: 'dr.meera', password: 'nope nope nope' } }));
    expect(wrong.status).toBe(401);
    expect(await wrong.json()).toEqual({ error: 'Wrong username or password.' });
  });

  it('reports who is signed in, and logs out', async () => {
    const me = await import('../../src/app/api/auth/me/route');
    const logout = await import('../../src/app/api/auth/logout/route');
    expect(me.GET(request('/api/auth/me')).status).toBe(401);
    const cookie = await login('nurse.ravi');
    expect(await me.GET(request('/api/auth/me', { cookie })).json()).toMatchObject({ user: { name: 'Nurse Ravi', role: 'nurse' } });
    expect(logout.POST(request('/api/auth/logout', { method: 'POST', cookie })).status).toBe(204);
    expect(me.GET(request('/api/auth/me', { cookie })).status).toBe(401);
  });
});

describe('role checks on staff endpoints', () => {
  const notes = { actorRole: 'doctor', notesText: 'Cetirizine 10 mg once daily for 5 days', language: 'en' };

  it('lets only a signed-in doctor structure notes, with a same-origin request', async () => {
    const { POST } = await import('../../src/app/api/visits/[id]/care-plan/structure/route');
    const url = '/api/visits/SYN-OPD-auth/care-plan/structure';
    expect((await POST(request(url, { method: 'POST', body: notes }), params('SYN-OPD-auth'))).status).toBe(401);
    const nurse = await login('nurse.ravi');
    expect((await POST(request(url, { method: 'POST', body: notes, cookie: nurse }), params('SYN-OPD-auth'))).status).toBe(403);
    const doctor = await login('dr.meera');
    expect((await POST(request(url, { method: 'POST', body: notes, cookie: doctor, origin: 'https://evil.example' }), params('SYN-OPD-auth'))).status).toBe(403);
    const ok = await POST(request(url, { method: 'POST', body: notes, cookie: doctor }), params('SYN-OPD-auth'));
    expect(ok.status).toBe(200);
    expect(store.queryAudit({ visitId: 'SYN-OPD-auth' }).events.map(event => `${event.role}:${event.action}:${event.result}`))
      .toEqual(['doctor:care_plan.structure:allowed', 'nurse:care_plan.structure:denied']);
  });

  it('rejects a body role that disagrees with the login, so an admin cannot act as a doctor', async () => {
    const { POST } = await import('../../src/app/api/visits/[id]/commands/route');
    const admin = await login('admin');
    const command = { encounterId: 'SYN-OPD-auth', expectedRevision: 0, actionId: 'action-admin-1', actorRole: 'doctor',
      command: { type: 'withdraw', factId: 'care-medicine-1', actorRole: 'doctor' } };
    expect((await POST(request('/api/visits/SYN-OPD-auth/commands', { method: 'POST', body: command, cookie: admin }), params('SYN-OPD-auth'))).status).toBe(403);
    expect((await POST(request('/api/visits/SYN-OPD-auth/commands', { method: 'POST', body: command }), params('SYN-OPD-auth'))).status).toBe(401);
  });

  it('makes demo resets admin-only and account management admin-only', async () => {
    const reset = await import('../../src/app/api/demo/reset/route');
    const users = await import('../../src/app/api/admin/users/route');
    const doctor = await login('dr.meera');
    expect((await reset.POST(request('/api/demo/reset', { method: 'POST', cookie: doctor }))).status).toBe(403);
    expect(users.GET(request('/api/admin/users', { cookie: doctor })).status).toBe(403);
    const admin = await login('admin');
    const created = await users.POST(request('/api/admin/users', { method: 'POST', cookie: admin,
      body: { username: 'desk.anu', name: 'Desk Anu', role: 'desk', initialPassword: 'first login pass' } }));
    expect(created.status).toBe(201);
    expect(await created.json()).toMatchObject({ user: { username: 'desk.anu', role: 'desk', mustChangePassword: true } });
    const listed = await (users.GET(request('/api/admin/users', { cookie: admin }))).json() as { users: Record<string, unknown>[] };
    expect(listed.users.map(user => user.username)).toEqual(['admin', 'desk.anu', 'dr.meera', 'nurse.ravi']);
    expect(JSON.stringify(listed)).not.toMatch(/scrypt|password_hash/);
  });

  it('lets a new account work straight away, flags the temporary password for a reminder, and clears it after a change', async () => {
    const structure = await import('../../src/app/api/visits/[id]/care-plan/structure/route');
    const password = await import('../../src/app/api/auth/password/route');
    const meRoute = await import('../../src/app/api/auth/me/route');
    store.createUser({ username: 'dr.new', name: 'Dr New', role: 'doctor', password: PASSWORD });
    const cookie = await login('dr.new');
    // A temporary password is a reminder in the app, never a block.
    expect((await structure.POST(request('/api/visits/SYN-OPD-auth/care-plan/structure', { method: 'POST', body: notes, cookie }), params('SYN-OPD-auth'))).status).toBe(200);
    expect(await (await meRoute.GET(request('/api/auth/me', { cookie }))).json()).toMatchObject({ user: { mustChangePassword: true } });
    expect((await password.POST(request('/api/auth/password', { method: 'POST', cookie, body: { currentPassword: PASSWORD, newPassword: 'my own new secret' } }))).status).toBe(204);
    expect(await (await meRoute.GET(request('/api/auth/me', { cookie }))).json()).toMatchObject({ user: { mustChangePassword: false } });
  });

  it('cannot be switched off any more, and refuses real data mode until every protection exists', async () => {
    vi.stubEnv('PAKKA_AUTH_ENFORCE', 'off');
    const { POST } = await import('../../src/app/api/visits/[id]/care-plan/structure/route');
    expect((await POST(request('/api/visits/SYN-OPD-auth/care-plan/structure', { method: 'POST', body: notes }), params('SYN-OPD-auth'))).status).toBe(401);
    const { GET } = await import('../../src/app/api/config/route');
    expect(await GET().json()).toMatchObject({ dataMode: 'synthetic', authEnforced: true });
    vi.stubEnv('PAKKA_DATA_MODE', 'real');
    expect(() => GET()).toThrow(/refused/);
  });
});
