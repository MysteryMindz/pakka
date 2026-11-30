import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthStore } from '../../src/server/auth-store';
import { ContentStore } from '../../src/server/content-store';
import seed from '../../seed/content/demo.json';
import { consentTexts } from '../../src/domain/consent';
import { realModeProblems } from '../../src/server/real-mode';
import { RegistrationService } from '../../src/server/registration-service';
import { RegistrationTurns } from '../../src/server/registration-turns';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;
type Json = Record<string, any>;
let path: string;
let auth: AuthStore;
let content: ContentStore;
let registration: RegistrationService;

beforeEach(() => {
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-content-${randomUUID()}.db`);
  auth = new AuthStore(path);
  content = new ContentStore(path);
  registration = new RegistrationService(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaContentStore: content, pakkaRegistrationService: registration });
  auth.createUser({ username: 'admin.asha', name: 'Asha Admin', role: 'admin', password: PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'admin.ravi', name: 'Ravi Admin', role: 'admin', password: PASSWORD, mustChangePassword: false });
  auth.createUser({ username: 'nurse.ravi', name: 'Nurse Ravi', role: 'nurse', password: PASSWORD, mustChangePassword: false });
});
afterEach(() => {
  vi.unstubAllEnvs();
  for (const key of ['pakkaAuthStore', 'pakkaContentStore', 'pakkaRegistrationService']) delete (globalThis as Global)[key];
  auth.close(); content.close(); registration.close();
  rmSync(path, { force: true });
});

async function cookieFor(username: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORD }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}

function request(url: string, options: { method?: string; cookie?: string; body?: unknown; origin?: boolean } = {}) {
  const headers: Record<string, string> = { 'content-type': 'application/json' };
  if (options.cookie) headers.cookie = options.cookie;
  if (options.origin !== false && options.method && options.method !== 'GET') headers.origin = ORIGIN;
  return new Request(`${ORIGIN}${url}`, { method: options.method ?? 'GET', headers,
    ...(options.body === undefined ? {} : { body: typeof options.body === 'string' ? options.body : JSON.stringify(options.body) }) });
}

const params = <T extends Record<string, string>>(value: T) => ({ params: Promise.resolve(value) });

async function routes() {
  return {
    overview: (await import('../../src/app/api/admin/content/route')).GET,
    kind: (await import('../../src/app/api/admin/content/[kind]/route')).GET,
    version: (await import('../../src/app/api/admin/content/[kind]/versions/[version]/route')).GET,
    draft: await import('../../src/app/api/admin/content/[kind]/draft/route'),
    publish: (await import('../../src/app/api/admin/content/[kind]/draft/publish/route')).POST,
    hospital: (await import('../../src/app/api/hospital/route')).GET,
    ask: (await import('../../src/app/api/hospital/ask/route')).POST,
  };
}

const reviewed = (text: string) => ({ text, status: 'reviewed', reviewedBy: 'Records office' });
const SEED_ROOMS = seed.rooms.length;

describe('hospital content editing (B13, C2–C5, C9)', () => {
  it('admins edit drafts, publish them in the right order, and every step is audited', async () => {
    const api = await routes();
    const asha = await cookieFor('admin.asha');
    const nurse = await cookieFor('nurse.ravi');

    // C2: admin only; everything starts as the fictional seed.
    expect(api.overview(request('/api/admin/content')).status).toBe(401);
    expect(api.overview(request('/api/admin/content', { cookie: nurse })).status).toBe(403);
    const overview = await api.overview(request('/api/admin/content', { cookie: asha })).json() as Json;
    expect(overview.fictionalBlocker).toBe(true);
    expect(overview.kinds.map((item: Json) => [item.kind, item.published.version, item.published.fictional, item.draft])).toEqual([
      ['hospital', 0, true, null], ['departments', 0, true, null], ['rooms', 0, true, null], ['answers', 0, true, null], ['schemes', 0, true, null],
    ]);

    // C4: a draft copied from the published seed; writes need the same origin; one draft at a time.
    const rooms = params({ kind: 'rooms' });
    expect((await api.draft.POST(request('/api/admin/content/rooms/draft', { method: 'POST', cookie: asha, body: {}, origin: false }), rooms)).status).toBe(403);
    expect((await api.draft.POST(request('/api/admin/content/rooms/draft', { method: 'POST', cookie: nurse, body: {} }), rooms)).status).toBe(403);
    const created = await api.draft.POST(request('/api/admin/content/rooms/draft', { method: 'POST', cookie: asha, body: { from: 'published' } }), rooms);
    expect(created.status).toBe(201);
    const draft = await created.json() as Json;
    expect(draft).toMatchObject({ version: 1, createdBy: { name: 'Asha Admin' } });
    expect(draft.data).toHaveLength(SEED_ROOMS);
    const again = await api.draft.POST(request('/api/admin/content/rooms/draft', { method: 'POST', cookie: asha, body: {} }), rooms);
    expect([again.status, (await again.json() as Json).reason]).toEqual([409, 'draft_exists']);
    expect((await api.draft.POST(request('/api/admin/content/wards/draft', { method: 'POST', cookie: asha, body: {} }), params({ kind: 'wards' }))).status).toBe(404);

    // Saving keeps invalid work (only publish needs it valid) and resets reviews on changed words.
    const data = structuredClone(draft.data) as Json[];
    data.push({ id: 'opd-22', name: { en: reviewed('Room 22'), hi: reviewed('कमरा 22') }, floor: '', directions: { en: reviewed('Second floor, by the lift.') } });
    const save = (body: unknown) => api.draft.PUT(request('/api/admin/content/rooms/draft', { method: 'PUT', cookie: asha, body }), rooms);
    const saved = await (await save({ data, expectedUpdatedAt: draft.updatedAt })).json() as Json;
    const added = SEED_ROOMS; // index of the new room
    expect(saved.data[added].name.hi).toEqual({ text: 'कमरा 22', status: 'draft', reviewedBy: null });
    expect(saved.data[added].name.en.status).toBe('draft');
    expect(saved.validation.errors).toContainEqual({ path: `${added}.floor`, message: 'Floor is 1 to 60 characters.' });
    const stale = await save({ data, expectedUpdatedAt: draft.updatedAt });
    expect(stale.status).toBe(409);
    expect(await stale.json()).toMatchObject({ reason: 'draft_changed', draft: { updatedAt: saved.updatedAt } });
    const malformed = await save({ data: [{ id: 'x', colour: 'red' }], expectedUpdatedAt: saved.updatedAt });
    expect([malformed.status, (await malformed.json() as Json).reason]).toEqual([422, 'malformed']);

    // C5: publish refuses while there are errors, then succeeds.
    const publish = (kind: string, body: unknown, cookie = asha) =>
      api.publish(request(`/api/admin/content/${kind}/draft/publish`, { method: 'POST', cookie, body }), params({ kind }));
    const invalid = await publish('rooms', { expectedUpdatedAt: saved.updatedAt });
    expect(await invalid.json()).toMatchObject({ reason: 'invalid', validation: { errors: [{ path: `${added}.floor` }] } });
    data[added].floor = 'Second floor';
    data[added].name.en = { text: 'Room 22', status: 'reviewed', reviewedBy: 'Records office' };
    const fixed = await (await save({ data, expectedUpdatedAt: saved.updatedAt })).json() as Json;
    expect(fixed.data[added].name.en.status).toBe('reviewed'); // unchanged words may now be marked reviewed
    expect((await publish('rooms', { expectedUpdatedAt: 'old' })).status).toBe(409);
    const live = await publish('rooms', { expectedUpdatedAt: fixed.updatedAt, note: 'Added room 22' });
    expect(live.status).toBe(200);
    expect(await live.json()).toMatchObject({ version: 1, fictional: false, publishedBy: { name: 'Asha Admin' }, approvedBy: { name: 'Asha Admin' }, note: 'Added room 22' });

    // Departments may only point at published rooms.
    const departments = params({ kind: 'departments' });
    const deptDraft = await (await api.draft.POST(request('/api/admin/content/departments/draft', { method: 'POST', cookie: asha, body: {} }), departments)).json() as Json;
    const deptData = structuredClone(deptDraft.data) as Json[];
    deptData.find(item => item.code === 'GM')!.roomId = 'opd-99';
    const deptSaved = await (await api.draft.PUT(request('/api/admin/content/departments/draft', { method: 'PUT', cookie: asha,
      body: { data: deptData, expectedUpdatedAt: deptDraft.updatedAt } }), departments)).json() as Json;
    expect(deptSaved.validation.warnings).toContainEqual({ path: '', message: 'Room "opd-99" is not in the published rooms yet; publish rooms first.' });
    expect(await (await publish('departments', { expectedUpdatedAt: deptSaved.updatedAt })).json())
      .toMatchObject({ reason: 'missing_reference', missing: [{ kind: 'rooms', id: 'opd-99' }] });
    deptData.find(item => item.code === 'GM')!.roomId = 'opd-22';
    const deptFixed = await (await api.draft.PUT(request('/api/admin/content/departments/draft', { method: 'PUT', cookie: asha,
      body: { data: deptData, expectedUpdatedAt: deptSaved.updatedAt } }), departments)).json() as Json;
    expect((await publish('departments', { expectedUpdatedAt: deptFixed.updatedAt })).status).toBe(200);

    // A rooms draft cannot strand a published department; discarding is allowed.
    const roomsAgain = await (await api.draft.POST(request('/api/admin/content/rooms/draft', { method: 'POST', cookie: asha, body: {} }), rooms)).json() as Json;
    const withoutRoom22 = (roomsAgain.data as Json[]).filter(room => room.id !== 'opd-22');
    const stranded = await (await api.draft.PUT(request('/api/admin/content/rooms/draft', { method: 'PUT', cookie: asha,
      body: { data: withoutRoom22, expectedUpdatedAt: roomsAgain.updatedAt } }), rooms)).json() as Json;
    expect(await (await publish('rooms', { expectedUpdatedAt: stranded.updatedAt })).json())
      .toMatchObject({ reason: 'missing_reference', missing: [{ kind: 'rooms', id: 'opd-22' }] });
    expect((await api.draft.DELETE(request('/api/admin/content/rooms/draft', { method: 'DELETE', cookie: asha }), rooms)).status).toBe(204);

    // C3: one kind with history; old versions stay readable.
    const roomsView = await (await api.kind(request('/api/admin/content/rooms', { cookie: asha }), rooms)).json() as Json;
    expect(roomsView).toMatchObject({ kind: 'rooms', published: { version: 1 }, draft: null, history: [{ version: 0, fictional: true }] });
    const seedVersion = await (await api.version(request('/api/admin/content/rooms/versions/0', { cookie: asha }), params({ kind: 'rooms', version: '0' }))).json() as Json;
    expect(seedVersion).toMatchObject({ version: 0, fictional: true, status: 'archived' });
    expect(seedVersion.data).toHaveLength(SEED_ROOMS);
    expect((await api.version(request('/api/admin/content/rooms/versions/9', { cookie: asha }), params({ kind: 'rooms', version: '9' }))).status).toBe(404);
    expect((await api.version(request('/api/admin/content/rooms/versions/x', { cookie: asha }), params({ kind: 'rooms', version: 'x' }))).status).toBe(404);

    // C9: the audit says what happened to which kind and version, never the content text.
    const events = auth.queryAudit({ limit: 500 }).events.filter(event => event.action.startsWith('content.'));
    expect(events.map(event => [event.action, event.result])).toEqual(expect.arrayContaining([
      ['content.draft.created', 'allowed'], ['content.draft.saved', 'allowed'], ['content.published', 'allowed'],
      ['content.publish.denied', 'denied'], ['content.draft.discarded', 'allowed'],
    ]));
    const roomsPublished = events.find(event => event.action === 'content.published' && JSON.parse(event.detail!).kind === 'rooms')!;
    expect(JSON.parse(roomsPublished.detail!)).toEqual({ kind: 'rooms', version: 1, note: 'Added room 22' });
    expect(events.filter(event => event.action === 'content.publish.denied').map(event => JSON.parse(event.detail!))).toEqual([
      { kind: 'rooms', version: 2, reason: 'missing_reference' }, { kind: 'departments', version: 1, reason: 'missing_reference' },
      { kind: 'rooms', version: 1, reason: 'draft_changed' }, { kind: 'rooms', version: 1, reason: 'invalid' },
    ]);
    expect(JSON.stringify(events)).not.toContain('Second floor, by the lift');
  }, 60_000); // several real (scrypt) logins and a file database

  it('in real mode a second admin must approve, and real mode stays refused until every kind is the hospital\'s own', async () => {
    const api = await routes();
    const asha = await cookieFor('admin.asha');
    const ravi = await cookieFor('admin.ravi');
    const problems = (step: number) => realModeProblems({ PAKKA_DB_PATH: path }, Date.now() + step * 120_000).join('\n');
    expect(problems(1)).toMatch(/fictional demo content/);

    // Synthetic mode: the author may publish (setting up before go-live).
    for (const kind of ['hospital', 'rooms', 'departments', 'schemes'] as const) {
      const made = await (await api.draft.POST(request(`/api/admin/content/${kind}/draft`, { method: 'POST', cookie: asha, body: {} }), params({ kind }))).json() as Json;
      expect((await api.publish(request(`/api/admin/content/${kind}/draft/publish`, { method: 'POST', cookie: asha, body: { expectedUpdatedAt: made.updatedAt } }), params({ kind }))).status).toBe(200);
    }
    expect(problems(2)).toMatch(/fictional demo content/); // answers are still the seed

    vi.stubEnv('PAKKA_DATA_MODE', 'real');
    const answers = params({ kind: 'answers' });
    const made = await (await api.draft.POST(request('/api/admin/content/answers/draft', { method: 'POST', cookie: asha, body: {} }), answers)).json() as Json;
    const own = await api.publish(request('/api/admin/content/answers/draft/publish', { method: 'POST', cookie: asha, body: { expectedUpdatedAt: made.updatedAt } }), answers);
    expect([own.status, (await own.json() as Json).reason]).toEqual([403, 'second_admin_required']);
    const approved = await api.publish(request('/api/admin/content/answers/draft/publish', { method: 'POST', cookie: ravi, body: { expectedUpdatedAt: made.updatedAt } }), answers);
    expect(await approved.json()).toMatchObject({ version: 1, publishedBy: { name: 'Ravi Admin' } });
    vi.stubEnv('PAKKA_DATA_MODE', '');

    const overview = await api.overview(request('/api/admin/content', { cookie: asha })).json() as Json;
    expect(overview.fictionalBlocker).toBe(false);
    // Content the author approved alone must be re-approved by a second admin before real patients see it.
    const left = problems(3);
    expect(left).not.toMatch(/fictional demo content/);
    expect(left).toMatch(/published rooms content was approved by the admin who wrote it/);
    expect(left).not.toMatch(/published answers content/);
  }, 60_000);
});

describe('public hospital reads and routing from published content (C6–C8)', () => {
  it('serves published text per language, answers questions, and drives routing, rooms and the wait estimate', async () => {
    const api = await routes();
    const fictional = await api.hospital(request('/api/hospital?lang=ta')).json() as Json;
    expect(fictional).toMatchObject({ fictional: true, version: { hospital: 0, rooms: 0, departments: 0 } });
    expect(fictional.hospital.name).toEqual({ text: 'Demo Government General Hospital (fictional)', language: 'en', draft: false });
    expect(fictional.departments[0]).toEqual({ code: 'PD', name: { text: 'Paediatrics', language: 'en', draft: false }, roomId: 'demo-room-12' });
    expect(api.hospital(request('/api/hospital?lang=fr')).status).toBe(422);

    // The hospital publishes its own rooms (with a Hindi draft translation) and departments.
    const admin = { id: 'u_1', name: 'Asha Admin' };
    const roomsDraft = content.createDraft('rooms', 'published', admin);
    const rooms = structuredClone(roomsDraft.data);
    rooms.find(room => room.id === 'demo-room-14')!.name.hi = { text: 'डेमो कमरा 14', status: 'draft', reviewedBy: null };
    content.publish('rooms', admin, content.saveDraft('rooms', rooms, admin, roomsDraft.updatedAt).updatedAt, null, false);

    const ask = (body: unknown) => api.ask(request('/api/hospital/ask', { method: 'POST', body }));
    expect(await (await ask({ exactText: 'Where do I register?', language: 'hi' })).json()).toMatchObject({
      kind: 'answered', answerId: 'registration', version: 0, fictional: true,
      directions: { roomId: 'demo-counter-1', floor: 'Ground floor', directions: { text: 'Just inside the main entrance, on the right.' } },
    });
    expect(await (await ask({ exactText: 'Where is the pharmacy', language: 'en' })).json()).toMatchObject({
      kind: 'answered', answer: { text: expect.stringContaining('Demo Counter 3 on the ground floor'), language: 'en' },
      directions: { roomId: 'demo-counter-3', floor: 'Ground floor' },
    });
    // B2: Hindi and Tamil questions find the same entries; their answers are labelled draft translations.
    expect(await (await ask({ exactText: 'दवाई कहाँ मिलेगी?', language: 'hi' })).json()).toMatchObject({
      kind: 'answered', answerId: 'pharmacy', answer: { language: 'hi', draft: true, text: expect.stringContaining('Demo Counter 3') } });
    expect(await (await ask({ exactText: 'கழிப்பறை எங்கே?', language: 'ta' })).json()).toMatchObject({
      kind: 'answered', answerId: 'toilet', answer: { language: 'ta', draft: true } });
    expect(await (await ask({ exactText: 'Where is the toilet', language: 'en' })).json()).toMatchObject({ kind: 'answered', directions: null });
    expect(await (await ask({ exactText: 'How many tablets should I take?', language: 'ta' })).json()).toMatchObject({
      kind: 'unknown', answer: { language: 'ta', draft: true, text: expect.stringContaining('Demo Counter 1') },
    });
    expect((await ask({ exactText: '', language: 'en' })).status).toBe(422);
    expect((await ask('not json')).status).toBe(422);

    // Registration routes with the published departments (Hindi keywords for a Hindi visit); the token shows the
    // room in the visit language, while the receipt and board keep English names.
    const turns = new RegistrationTurns(registration, null);
    let view = await turns.turn({ sessionId: null, language: 'hi', exactText: '', field: null, sttLanguage: null, actionId: randomUUID(),
      consent: { version: consentTexts.hi.version, language: 'hi', accepted: true } });
    for (const exactText of ['लक्ष्मी देवी', '45', 'महिला', '9841023456', 'तांबरम', 'बुखार और खांसी', '3 दिन']) {
      view = await turns.turn({ sessionId: view.sessionId, language: 'hi', exactText, field: null, sttLanguage: null, actionId: randomUUID() });
    }
    const receipt = registration.registerSession({ sessionId: view.sessionId, actionId: randomUUID(), syntheticAcknowledged: true });
    expect(receipt).toMatchObject({ department: 'General Medicine', room: 'Demo Room 14', language: 'hi' });
    registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
      answers: { name: 'Arun Kumar', age: '50', sex: 'male', mobile: '9841023457', location: 'Tambaram', problem: 'Fever', duration: '1 day' } });
    const later = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
      answers: { name: 'Meena R', age: '30', sex: 'female', mobile: '9841023458', location: 'Tambaram', problem: 'Cough', duration: '3 days' } });
    const status = registration.tokenStatus(later.encounterId)!;
    expect(status).toMatchObject({ status: 'waiting', peopleAhead: 2, estimate: { minutes: 4, basis: '2 ahead · 2 doctors · about 4 min each' },
      roomDetails: { name: { text: 'Demo Room 14', language: 'en' }, floor: 'Ground floor' } });
    expect(registration.tokenStatus(receipt.encounterId)!.roomDetails!.name).toEqual({ text: 'डेमो कमरा 14', language: 'hi', draft: true });

    // No doctor on duty: no estimate, with the reason.
    const deptDraft = content.createDraft('departments', 'published', admin);
    const departments = structuredClone(deptDraft.data);
    departments.find(item => item.code === 'GM')!.doctorsOnDuty = 0;
    content.publish('departments', admin, content.saveDraft('departments', departments, admin, deptDraft.updatedAt).updatedAt, null, false);
    expect(registration.tokenStatus(later.encounterId)).toMatchObject({ estimate: null, reason: 'no_doctor_on_duty' });
    const published = await api.hospital(request('/api/hospital?lang=hi')).json() as Json;
    expect(published.version).toEqual({ hospital: 0, rooms: 1, departments: 1 }); // versions count per kind
    expect(published.departments[1]).not.toHaveProperty('doctorsOnDuty');
  });
});
