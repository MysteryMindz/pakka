// Ayushman desk case tracker endpoints (B12, docs/api-contract-claim-case.md K1–K3).
import type { CaseEventKind } from '../domain/claim-case';
import { isNamedError } from './errors';
import { ruleForCase } from './visit-service';
import { authStore, guard } from './auth';
import type { SessionUser } from './auth-store';
import { ClaimCaseService } from './claim-case-service';
import { demoService } from './demo';

const noStore = { 'Cache-Control': 'no-store' };
const READERS = ['desk', 'doctor', 'nurse', 'admin'] as const;
const WRITERS = ['desk', 'nurse'] as const;
/** A nurse records the ward steps; everything on the scheme portal is the desk's (the Mitra's). */
const NURSE_STEPS: CaseEventKind[] = ['admitted', 'discharged'];
const SYNTHETIC_ONLY = 'The Ayushman desk works only with synthetic cases until official package rules are loaded.';

const globalCases = globalThis as typeof globalThis & { pakkaClaimCases?: ClaimCaseService };
export function claimCaseService(): ClaimCaseService {
  if (!globalCases.pakkaClaimCases) globalCases.pakkaClaimCases = new ClaimCaseService();
  return globalCases.pakkaClaimCases;
}

const error = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error: message, ...extra }, { status, headers: noStore });

/** Synthetic inpatient cases only, like the claim pack. */
function caseProblem(id: string): Response | null {
  if (!/^SYN-[A-Za-z0-9-]+$/.test(id)) return error(422, SYNTHETIC_ONLY, { reason: 'synthetic_only' });
  const snapshot = demoService().get(id);
  if (!snapshot) return error(404, 'Visit not found.');
  if (snapshot.encounter.kind !== 'inpatient') return error(422, 'Only inpatient cases go to the Ayushman desk.', { reason: 'not_inpatient' });
  return null;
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

const person = (user: SessionUser) => ({ name: user.name, role: user.role });
const defaultReminder = { id: 'claim-reminder-default', version: 'synthetic-1', claimTargetDays: 7,
  claimTargetSource: 'Illustrative reminder until a claim package is chosen, not an official PM-JAY timeline.' };
const view = (id: string) => claimCaseService().view(id, ruleForCase(demoService().get(id)) ?? defaultReminder);

/** K1 */
export function caseResponse(request: Request, id: string): Response {
  const check = guard(request, { roles: READERS, action: 'claim_case.read', visitId: id });
  if ('response' in check) return check.response;
  return caseProblem(id) ?? Response.json(view(id), { headers: noStore });
}

/** K2 */
export async function recordStepResponse(request: Request, id: string): Promise<Response> {
  const check = guard(request, { roles: WRITERS, action: 'claim_case.write', visitId: id, write: true });
  if ('response' in check) return check.response;
  const problem = caseProblem(id);
  if (problem) return problem;
  const body = await jsonBody(request);
  if (!body || typeof body.actionId !== 'string') return error(422, 'kind, at and actionId are required.');
  if (check.user.role === 'nurse' && !NURSE_STEPS.includes(body.kind as CaseEventKind)) {
    return error(403, 'Only the Ayushman desk records scheme portal steps.', { reason: 'role' });
  }
  try {
    const { event, created } = claimCaseService().record({ encounterId: id, kind: body.kind, at: body.at, reference: body.reference, note: body.note,
      actionId: body.actionId, by: person(check.user) });
    if (created) authStore().audit({ user: check.user, visitId: id, action: 'claim_case.step', result: 'allowed', detail: JSON.stringify({ kind: event.kind }) });
    return Response.json({ event, case: view(id) }, { status: 201, headers: noStore });
  } catch (caught) {
    if (isNamedError(caught, 'CaseEventRefused')) return error(422, caught.message, { reason: 'refused', case: view(id) });
    throw caught;
  }
}

/** K3 */
export async function withdrawStepResponse(request: Request, id: string, eventId: string): Promise<Response> {
  const check = guard(request, { roles: WRITERS, action: 'claim_case.write', visitId: id, write: true });
  if ('response' in check) return check.response;
  const problem = caseProblem(id);
  if (problem) return problem;
  const body = await jsonBody(request);
  if (!body || typeof body.reason !== 'string') return error(422, 'reason is required.');
  try {
    const event = claimCaseService().withdraw({ encounterId: id, eventId, reason: body.reason, by: person(check.user) });
    authStore().audit({ user: check.user, visitId: id, action: 'claim_case.withdrawn', result: 'allowed', detail: JSON.stringify({ kind: event.kind }) });
    return Response.json({ event, case: view(id) }, { headers: noStore });
  } catch (caught) {
    if (isNamedError(caught, 'CaseEventRefused')) return error(422, caught.message, { reason: 'refused' });
    throw caught;
  }
}
