// Hospital content endpoints (B13, docs/api-contract-content.md C2–C6, C9).
// Admin endpoints edit drafts and publish; public endpoints only ever read published content.
import {
  answerFromContent, contentKinds, localized, noAnswer,
  type ContentKind, type ContentShapeError, type LocalText,
} from '../domain/content';
import { isLanguageCode, type LanguageCode } from '../domain/languages';
import { authStore, guard } from './auth';
import type { SessionUser } from './auth-store';
import { ContentStore, type ContentRefusal, type Person } from './content-store';
import { isNamedError } from './errors';

const noStore = { 'Cache-Control': 'no-store' };
const MAX_DRAFT_BYTES = 512 * 1024;

const globalContent = globalThis as typeof globalThis & { pakkaContentStore?: ContentStore };
export function contentStore(): ContentStore {
  if (!globalContent.pakkaContentStore) globalContent.pakkaContentStore = new ContentStore();
  return globalContent.pakkaContentStore;
}

const isKind = (value: string): value is ContentKind => (contentKinds as readonly string[]).includes(value);
const person = (user: SessionUser): Person => ({ id: user.id, name: user.name });
const error = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error: message, ...extra }, { status, headers: noStore });

/** The second-admin rule follows the configured mode itself, so a refused real-mode start never weakens it. */
const realModeConfigured = () => process.env.PAKKA_DATA_MODE?.trim() === 'real';

class BadRequest extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'BadRequest'; }
}

async function jsonBody(request: Request, limit: number): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > limit) throw new BadRequest(413, 'Request is too large.');
  let body: unknown;
  try { body = JSON.parse(text); } catch { throw new BadRequest(422, 'Invalid JSON.'); }
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new BadRequest(422, 'Invalid request.');
  return body as Record<string, unknown>;
}

function audit(user: SessionUser, action: string, result: 'allowed' | 'denied', detail: Record<string, unknown>): void {
  authStore().audit({ user, visitId: null, action, result, detail: JSON.stringify(detail) });
}

function failure(caught: unknown): Response {
  if (isNamedError<ContentRefusal>(caught, 'ContentRefusal')) return error(caught.status, caught.message, { reason: caught.reason, ...caught.details });
  if (isNamedError<ContentShapeError>(caught, 'ContentShapeError')) return error(422, caught.message, { reason: 'malformed' });
  if (isNamedError<BadRequest>(caught, 'BadRequest')) return error(caught.status, caught.message);
  throw caught;
}

function adminGuard(request: Request, action: string, write = false) {
  return guard(request, { roles: ['admin'], action, write });
}

function unknownKind(kind: string): Response | null {
  return isKind(kind) ? null : error(404, `Unknown content kind "${kind.slice(0, 40)}".`);
}

// ---- C2, C3: admin reads -------------------------------------------------------------------

export function overviewResponse(request: Request): Response {
  const check = adminGuard(request, 'admin.content.read');
  if ('response' in check) return check.response;
  const store = contentStore();
  const kinds = contentKinds.map(kind => {
    const published = store.published(kind);
    const draft = store.draft(kind);
    return {
      kind,
      published: { version: published.version, fictional: published.fictional, publishedAt: published.publishedAt, publishedBy: published.publishedBy },
      draft: draft && { version: draft.version, updatedAt: draft.updatedAt, updatedBy: draft.updatedBy,
        errors: draft.validation.errors.length, warnings: draft.validation.warnings.length },
    };
  });
  return Response.json({ fictionalBlocker: !store.hospitalContentComplete(), kinds }, { headers: noStore });
}

export function kindResponse(request: Request, kind: string): Response {
  const check = adminGuard(request, 'admin.content.read');
  if ('response' in check) return check.response;
  const bad = unknownKind(kind);
  if (bad) return bad;
  const store = contentStore();
  const key = kind as ContentKind;
  return Response.json({ kind, published: store.published(key), draft: store.draft(key), history: store.history(key) }, { headers: noStore });
}

export function versionResponse(request: Request, kind: string, versionText: string): Response {
  const check = adminGuard(request, 'admin.content.read');
  if ('response' in check) return check.response;
  const bad = unknownKind(kind);
  if (bad) return bad;
  const version = Number(versionText);
  if (!/^\d{1,6}$/.test(versionText) || !Number.isSafeInteger(version)) return error(404, 'No such version.');
  const found = contentStore().version(kind as ContentKind, version);
  return found ? Response.json(found, { headers: noStore }) : error(404, 'No such version.');
}

// ---- C4: draft lifecycle ---------------------------------------------------------------------

export async function createDraftResponse(request: Request, kind: string): Promise<Response> {
  const check = adminGuard(request, 'admin.content.write', true);
  if ('response' in check) return check.response;
  const bad = unknownKind(kind);
  if (bad) return bad;
  try {
    const body = await jsonBody(request, 1000);
    const from = body.from ?? 'published';
    if (from !== 'published' && from !== 'empty') return error(422, 'from must be "published" or "empty".');
    const draft = contentStore().createDraft(kind as ContentKind, from, person(check.user));
    audit(check.user, 'content.draft.created', 'allowed', { kind, version: draft.version, from });
    return Response.json(draft, { status: 201, headers: noStore });
  } catch (caught) {
    return failure(caught);
  }
}

export async function saveDraftResponse(request: Request, kind: string): Promise<Response> {
  const check = adminGuard(request, 'admin.content.write', true);
  if ('response' in check) return check.response;
  const bad = unknownKind(kind);
  if (bad) return bad;
  try {
    const body = await jsonBody(request, MAX_DRAFT_BYTES);
    if (typeof body.expectedUpdatedAt !== 'string') return error(422, 'expectedUpdatedAt is required.');
    if (!('data' in body)) return error(422, 'data is required.');
    const draft = contentStore().saveDraft(kind as ContentKind, body.data, person(check.user), body.expectedUpdatedAt);
    audit(check.user, 'content.draft.saved', 'allowed', { kind, version: draft.version });
    return Response.json(draft, { headers: noStore });
  } catch (caught) {
    return failure(caught);
  }
}

export function discardDraftResponse(request: Request, kind: string): Response {
  const check = adminGuard(request, 'admin.content.write', true);
  if ('response' in check) return check.response;
  const bad = unknownKind(kind);
  if (bad) return bad;
  const store = contentStore();
  const draft = store.draft(kind as ContentKind);
  if (store.discardDraft(kind as ContentKind)) audit(check.user, 'content.draft.discarded', 'allowed', { kind, version: draft?.version ?? null });
  return new Response(null, { status: 204, headers: noStore });
}

// ---- C5: publish -----------------------------------------------------------------------------

export async function publishResponse(request: Request, kind: string): Promise<Response> {
  const check = adminGuard(request, 'admin.content.publish', true);
  if ('response' in check) return check.response;
  const bad = unknownKind(kind);
  if (bad) return bad;
  let version: number | null = null;
  try {
    const body = await jsonBody(request, 2000);
    if (typeof body.expectedUpdatedAt !== 'string') return error(422, 'expectedUpdatedAt is required.');
    if (body.note !== undefined && body.note !== null && (typeof body.note !== 'string' || body.note.length > 200)) {
      return error(422, 'note must be text of at most 200 characters.');
    }
    const note = typeof body.note === 'string' && body.note.trim() ? body.note.trim() : null;
    version = contentStore().draft(kind as ContentKind)?.version ?? null;
    const published = contentStore().publish(kind as ContentKind, person(check.user), body.expectedUpdatedAt, note, realModeConfigured());
    audit(check.user, 'content.published', 'allowed', { kind, version: published.version, note });
    return Response.json(published, { headers: noStore });
  } catch (caught) {
    if (isNamedError<ContentRefusal>(caught, 'ContentRefusal')) audit(check.user, 'content.publish.denied', 'denied', { kind, version, reason: caught.reason });
    return failure(caught);
  }
}

// ---- C6: public reads ------------------------------------------------------------------------

function languageFrom(value: unknown): LanguageCode | null {
  if (value === null || value === undefined || value === '') return 'en';
  return isLanguageCode(value) ? value : null;
}

export function hospitalResponse(request: Request): Response {
  const lang = languageFrom(new URL(request.url).searchParams.get('lang'));
  if (!lang) return error(422, 'Unknown language.');
  const store = contentStore();
  const hospital = store.published('hospital');
  const rooms = store.published('rooms');
  const departments = store.published('departments');
  const text = (value: LocalText) => localized(value, lang);
  const details = hospital.data;
  return Response.json({
    version: { hospital: hospital.version, rooms: rooms.version, departments: departments.version },
    fictional: hospital.fictional || rooms.fictional || departments.fictional,
    hospital: {
      name: text(details.name), address: text(details.address), helpDesk: text(details.helpDesk),
      emergencyEntrance: text(details.emergencyEntrance), openingHours: text(details.openingHours),
      ...(details.phone ? { phone: details.phone } : {}),
    },
    rooms: rooms.data.map(room => ({ id: room.id, name: text(room.name), floor: room.floor, directions: text(room.directions) })),
    departments: departments.data.map(department => ({ code: department.code, name: text(department.name), roomId: department.roomId })),
  }, { headers: noStore });
}

export async function askResponse(request: Request): Promise<Response> {
  let body: Record<string, unknown>;
  try {
    body = await jsonBody(request, 2000);
  } catch (caught) {
    return failure(caught);
  }
  const language = languageFrom(body.language);
  if (!language) return error(422, 'Unknown language.');
  if (typeof body.exactText !== 'string' || !body.exactText.trim() || body.exactText.length > 300) {
    return error(422, 'exactText is required (up to 300 characters).');
  }
  const store = contentStore();
  const answers = store.published('answers');
  const hospital = store.published('hospital');
  const fictional = answers.fictional || hospital.fictional;
  const result = answerFromContent(answers.data, body.exactText, language);
  if (result.kind === 'unknown') {
    return Response.json({ kind: 'unknown', answer: noAnswer(hospital.data.helpDesk, language), fictional }, { headers: noStore });
  }
  const room = result.entry.roomId ? store.published('rooms').data.find(item => item.id === result.entry.roomId) : undefined;
  return Response.json({
    kind: 'answered', answer: localized(result.entry.answer, language), answerId: result.entry.id, version: answers.version, fictional,
    directions: room ? { roomId: room.id, name: localized(room.name, language), floor: room.floor, directions: localized(room.directions, language) } : null,
  }, { headers: noStore });
}
