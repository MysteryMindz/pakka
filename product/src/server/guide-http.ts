// Hospital guide endpoints (B4, docs/api-contract-guide.md G2–G4, G6).
import { guideIntent, sentence, whereNow, type GuideView } from '../domain/guide';
import { packFor } from '../domain/language-packs';
import { isLanguageCode, type LanguageCode } from '../domain/languages';
import { authStore, guard, VISIT_READERS } from './auth';
import type { SessionUser } from './auth-store';
import { dataMode } from './config';
import { contentStore } from './content-http';
import { demoService } from './demo';
import { isNamedError } from './errors';
import { GuideService, type GuideRefusal } from './guide-service';
import { registrationService } from './registration-demo';
import { isVisitIdForMode } from './visit-ids';

const noStore = { 'Cache-Control': 'no-store' };
/** Who may move the guide on: the patient themself, or the staff walking with them. */
const GUIDE_WRITERS = ['patient', 'nurse', 'desk'] as const;

const globalGuide = globalThis as typeof globalThis & { pakkaGuideService?: GuideService };
export function guideService(): GuideService {
  if (!globalGuide.pakkaGuideService) globalGuide.pakkaGuideService = new GuideService();
  return globalGuide.pakkaGuideService;
}

const error = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error: message, ...extra }, { status, headers: noStore });

function snapshotFor(id: string) {
  if (!isVisitIdForMode(id, dataMode())) return null;
  return demoService().get(id);
}

/** The asked language, else the language the patient registered in, else English. */
function languageFor(id: string, asked: unknown): LanguageCode | null {
  if (asked !== null && asked !== undefined && asked !== '') return isLanguageCode(asked) ? asked : null;
  return registrationService().get(id)?.language ?? 'en';
}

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

function audit(user: SessionUser, visitId: string, action: string, detail: Record<string, unknown>): void {
  authStore().audit({ user, visitId, action, result: 'allowed', detail: JSON.stringify(detail) });
}

function refusal(caught: unknown, guide: () => GuideView): Response {
  if (!isNamedError<GuideRefusal>(caught, 'GuideRefusal')) throw caught;
  return error(caught.status, caught.message, { reason: caught.reason, ...(caught.reason === 'plan_changed' ? { guide: guide() } : {}) });
}

/** G2 */
export function guideResponse(request: Request, id: string): Response {
  const check = guard(request, { roles: VISIT_READERS, action: 'guide.read', visitId: id });
  if ('response' in check) return check.response;
  const language = languageFor(id, new URL(request.url).searchParams.get('lang'));
  if (!language) return error(422, 'Unsupported language.');
  const snapshot = snapshotFor(id);
  if (!snapshot) return error(404, 'Visit not found.');
  return Response.json(guideService().view(snapshot, contentStore(), language), { headers: noStore });
}

/** G3 */
export async function stepDoneResponse(request: Request, id: string, stepId: string): Promise<Response> {
  const check = guard(request, { roles: GUIDE_WRITERS, action: 'guide.write', visitId: id, write: true });
  if ('response' in check) return check.response;
  const body = await jsonBody(request);
  if (!body || typeof body.actionId !== 'string') return error(422, 'planRevision and actionId are required.');
  const language = languageFor(id, body.language);
  if (!language) return error(422, 'Unsupported language.');
  const snapshot = snapshotFor(id);
  if (!snapshot) return error(404, 'Visit not found.');
  const service = guideService();
  try {
    const view = service.markDone(snapshot, contentStore(), { stepId, planRevision: body.planRevision, actionId: body.actionId, role: check.user.role, language });
    audit(check.user, id, 'guide.step_done', { stepId, planRevision: view.planRevision });
    return Response.json(view, { headers: noStore });
  } catch (caught) {
    return refusal(caught, () => service.view(snapshot, contentStore(), language));
  }
}

/** G4 */
export async function sayResponse(request: Request, id: string): Promise<Response> {
  const check = guard(request, { roles: GUIDE_WRITERS, action: 'guide.write', visitId: id, write: true });
  if ('response' in check) return check.response;
  const body = await jsonBody(request);
  if (!body || typeof body.actionId !== 'string' || !/^[A-Za-z0-9-]{8,100}$/.test(body.actionId)) return error(422, 'exactText, planRevision and actionId are required.');
  if (typeof body.exactText !== 'string' || !body.exactText.trim() || body.exactText.length > 300) return error(422, 'exactText is required (up to 300 characters).');
  const language = languageFor(id, body.language);
  if (!language) return error(422, 'Unsupported language.');
  const snapshot = snapshotFor(id);
  if (!snapshot) return error(404, 'Visit not found.');
  const service = guideService();
  const content = contentStore();
  const exactText = body.exactText.trim();
  const intent = guideIntent(exactText, language);
  const respond = (guide: GuideView, reply: ReturnType<typeof whereNow>, extra: { doneStep?: string | null; alertId?: string | null } = {}) => {
    audit(check.user, id, 'guide.say', { intent });
    return Response.json({ intent, reply, doneStep: extra.doneStep ?? null, alertId: extra.alertId ?? null, guide }, { headers: noStore });
  };

  // A danger phrase always reaches a nurse, whatever the plan's state.
  if (intent === 'danger') {
    const pack = packFor(language);
    const alert = registrationService().createSafetyAlert({ exactText, actionId: body.actionId, encounterId: id });
    return respond(service.view(snapshot, content, language), { text: pack.emergencyMessage, language, draft: pack.status !== 'reviewed' }, { alertId: alert.id });
  }
  const view = service.view(snapshot, content, language);
  if (body.planRevision !== view.planRevision) {
    return error(409, 'The doctor changed the plan; here are the new steps.', { reason: 'plan_changed', guide: view });
  }
  if (intent === 'unknown') return respond(view, sentence('unknown', language));
  const repeated = intent === 'done' ? service.stepForAction(id, body.actionId) : null;
  if (!repeated && (intent === 'where_now' || view.status !== 'ready' || !view.current)) return respond(view, whereNow(view));
  try {
    const doneStep = repeated?.stepId ?? view.current!;
    const next = service.markDone(snapshot, content, { stepId: doneStep, planRevision: view.planRevision, actionId: body.actionId, role: check.user.role, language });
    const marked = sentence('doneThen', language);
    const then = whereNow(next);
    return respond(next, { text: `${marked.text} ${then.text}`, language: marked.language, draft: marked.draft || then.draft }, { doneStep });
  } catch (caught) {
    return refusal(caught, () => service.view(snapshot, content, language));
  }
}
