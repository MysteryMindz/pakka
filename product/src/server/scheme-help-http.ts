// Scheme help endpoints (B8, docs/api-contract-schemes.md S3–S7).
import type { VisitType } from '../domain/content';
import { isLanguageCode, type LanguageCode } from '../domain/languages';
import { matchSchemes, parseSchemeAnswers, schemeQuestionsFor, stateFromPlace, type SchemeAnswers } from '../domain/schemes';
import { authStore, guard } from './auth';
import type { SessionUser } from './auth-store';
import { dataMode } from './config';
import { contentStore } from './content-http';
import { demoService } from './demo';
import { isNamedError } from './errors';
import { registrationService } from './registration-demo';
import { indiaDay } from './registration-service';
import { SchemeHelpService, type SchemeHelpRefusal, type StoredSchemeHelp } from './scheme-help-service';
import { isVisitIdForMode } from './visit-ids';

const noStore = { 'Cache-Control': 'no-store' };
const READERS = ['patient', 'desk', 'nurse', 'doctor', 'admin'] as const;
const ANSWERERS = ['patient', 'desk', 'nurse', 'admin'] as const;
const DESK = ['desk', 'admin'] as const;

const globalSchemes = globalThis as typeof globalThis & { pakkaSchemeHelp?: SchemeHelpService };
export function schemeHelpService(): SchemeHelpService {
  if (!globalSchemes.pakkaSchemeHelp) globalSchemes.pakkaSchemeHelp = new SchemeHelpService();
  return globalSchemes.pakkaSchemeHelp;
}

const error = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error: message, ...extra }, { status, headers: noStore });

async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > 2000) return null;
  try {
    const body: unknown = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

/** What the visit itself says: never taken from the request. */
function visitFacts(id: string): { visitType: VisitType; age70: 'yes' | 'no' | null; place: string | null; language: LanguageCode } | null {
  if (!isVisitIdForMode(id, dataMode())) return null;
  const snapshot = demoService().get(id);
  if (!snapshot) return null;
  const fact = (name: string) => snapshot.encounter.facts.findLast(item => item.kind === `registration_${name}`)?.value ?? null;
  const age = fact('age');
  return {
    visitType: snapshot.encounter.kind === 'inpatient' ? 'admission' : 'opd',
    age70: age !== null && /^\d+$/.test(age) ? (Number(age) >= 70 ? 'yes' : 'no') : null,
    place: fact('location'),
    language: registrationService().get(id)?.language ?? 'en',
  };
}

/** S3: the questions, the answers (with the visit's own facts) and the three lists. */
function view(id: string, language: LanguageCode, stored: StoredSchemeHelp | null) {
  const facts = visitFacts(id)!;
  const schemes = contentStore().published('schemes');
  const base = { questions: schemeQuestionsFor(language), fictional: schemes.fictional, language,
    suggestedState: stateFromPlace(facts.place), desk: stored?.desk ?? { status: 'pending', checkedAt: null, checkedBy: null, outcome: null, note: null } };
  if (!stored) {
    return { status: 'not_started' as const, ...base, answers: { visitType: facts.visitType, age70: facts.age70 }, mightApply: [], askDesk: [], notForThisVisit: [] };
  }
  const answers: SchemeAnswers = { ...stored.answers, visitType: facts.visitType, age70: facts.age70 };
  return { status: 'answered' as const, ...base, answeredAt: stored.answeredAt, answers, ...matchSchemes(schemes.data, answers, language) };
}

function languageFor(id: string, asked: unknown): LanguageCode | null {
  if (asked === null || asked === undefined || asked === '') return visitFacts(id)?.language ?? 'en';
  return isLanguageCode(asked) ? asked : null;
}

function audit(user: SessionUser, visitId: string | null, action: string, detail: Record<string, unknown> | null = null): void {
  authStore().audit({ user, visitId, action, result: 'allowed', detail: detail ? JSON.stringify(detail) : null });
}

/** S3 */
export function schemeHelpResponse(request: Request, id: string): Response {
  const check = guard(request, { roles: READERS, action: 'scheme_help.read', visitId: id });
  if ('response' in check) return check.response;
  if (!visitFacts(id)) return error(404, 'Visit not found.');
  const language = languageFor(id, new URL(request.url).searchParams.get('lang'));
  if (!language) return error(422, 'Unsupported language.');
  return Response.json(view(id, language, schemeHelpService().get(id)), { headers: noStore });
}

/** S4 */
export async function answersResponse(request: Request, id: string): Promise<Response> {
  const check = guard(request, { roles: ANSWERERS, action: 'scheme_help.write', visitId: id, write: true });
  if ('response' in check) return check.response;
  if (!visitFacts(id)) return error(404, 'Visit not found.');
  const body = await jsonBody(request);
  if (!body || typeof body.actionId !== 'string') return error(422, 'answers and actionId are required.');
  const language = languageFor(id, body.language);
  if (!language) return error(422, 'Unsupported language.');
  try {
    const answers = parseSchemeAnswers(body.answers);
    const { saved, created } = schemeHelpService().saveAnswers(id, answers, body.actionId, check.user.role);
    if (created) audit(check.user, id, 'scheme_help.answered');
    return Response.json(view(id, language, saved), { headers: noStore });
  } catch (caught) {
    if (isNamedError(caught, 'InvalidSchemeAnswers')) return error(422, caught.message, { reason: 'invalid' });
    if (isNamedError<SchemeHelpRefusal>(caught, 'SchemeHelpRefusal')) return error(caught.status, caught.message, { reason: caught.reason });
    throw caught;
  }
}

/** S5 */
export async function deskCheckResponse(request: Request, id: string): Promise<Response> {
  const check = guard(request, { roles: DESK, action: 'scheme_help.write', visitId: id, write: true });
  if ('response' in check) return check.response;
  if (!visitFacts(id)) return error(404, 'Visit not found.');
  const body = await jsonBody(request);
  if (!body || typeof body.actionId !== 'string') return error(422, 'outcome and actionId are required.');
  try {
    const { saved, created } = schemeHelpService().deskCheck(id, { outcome: body.outcome, note: body.note, actionId: body.actionId, by: check.user.name });
    if (created) audit(check.user, id, 'scheme_help.desk_checked', { outcome: saved.desk.outcome });
    return Response.json(view(id, languageFor(id, body.language) ?? 'en', saved), { headers: noStore });
  } catch (caught) {
    if (isNamedError<SchemeHelpRefusal>(caught, 'SchemeHelpRefusal')) return error(caught.status, caught.message, { reason: caught.reason });
    throw caught;
  }
}

/** S6 */
export function deskListResponse(request: Request): Response {
  const check = guard(request, { roles: DESK, action: 'scheme_help.list' });
  if ('response' in check) return check.response;
  const params = new URL(request.url).searchParams;
  const day = params.get('day') ?? indiaDay();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) return error(422, 'day must be YYYY-MM-DD.');
  const status = params.get('status');
  if (status !== null && status !== 'pending' && status !== 'checked') return error(422, 'status must be pending or checked.');
  const items = schemeHelpService().listForDay(day, status).flatMap(stored => {
    const facts = visitFacts(stored.encounterId);
    if (!facts) return [];
    const receipt = registrationService().get(stored.encounterId);
    const name = receipt?.encounter.facts.findLast(fact => fact.kind === 'registration_name')?.value ?? null;
    const result = matchSchemes(contentStore().published('schemes').data, { ...stored.answers, visitType: facts.visitType, age70: facts.age70 }, 'en');
    return [{ encounterId: stored.encounterId, token: receipt?.token ?? null, name, answeredAt: stored.answeredAt,
      mightApply: result.mightApply.map(item => item.schemeId), askDesk: result.askDesk.map(item => item.schemeId), desk: stored.desk }];
  });
  audit(check.user, null, 'scheme_help.list_read');
  return Response.json({ day, items }, { headers: noStore });
}
