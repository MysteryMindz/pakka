// Phone registration endpoints (B7, docs/api-contract-phone.md P1–P3). Public like the kiosk; the browser simulator is
// same-origin. A real telephony provider would call these through its own signed webhook adapter.
import { authStore, sameOrigin } from './auth';
import { dataMode } from './config';
import { isNamedError } from './errors';
import { PhoneService, type PhoneRefusal } from './phone-service';
import { registrationTurns } from './providers';
import { registrationService } from './registration-demo';
import type { RegistrationRateLimited } from './registration-turns';

const noStore = { 'Cache-Control': 'no-store' };

const globalPhone = globalThis as typeof globalThis & { pakkaPhoneService?: PhoneService };
export function phoneService(): PhoneService {
  if (!globalPhone.pakkaPhoneService) {
    globalPhone.pakkaPhoneService = new PhoneService({ turns: registrationTurns, registration: registrationService, auth: authStore, dataMode });
  }
  return globalPhone.pakkaPhoneService;
}

const error = (status: number, message: string, extra: Record<string, unknown> = {}, headers: Record<string, string> = {}) =>
  Response.json({ error: message, ...extra }, { status, headers: { ...noStore, ...headers } });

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

function failure(caught: unknown): Response {
  if (isNamedError<PhoneRefusal>(caught, 'PhoneRefusal')) return error(caught.status, caught.message, { reason: caught.reason });
  if (isNamedError<RegistrationRateLimited>(caught, 'RegistrationRateLimited')) {
    return error(429, caught.message, { retryAfterSeconds: caught.retryAfterSeconds }, { 'Retry-After': String(caught.retryAfterSeconds) });
  }
  if (isNamedError(caught, 'SessionNotFound')) return error(404, caught.message);
  if (isNamedError(caught, 'SessionConflict')) return error(409, caught.message);
  return error(422, caught instanceof Error ? caught.message : 'Call step failed.');
}

async function guarded(request: Request, run: (body: Record<string, unknown>) => Promise<Response>): Promise<Response> {
  if (!sameOrigin(request)) return error(403, 'Cross-site request refused.');
  const body = await jsonBody(request);
  if (!body) return error(422, 'Invalid request.');
  try {
    return await run(body);
  } catch (caught) {
    return failure(caught);
  }
}

/** P1 */
export function startCallResponse(request: Request): Promise<Response> {
  return guarded(request, async body => Response.json(await phoneService().start({
    callerNumber: typeof body.callerNumber === 'string' ? body.callerNumber : '',
    syntheticAcknowledged: body.syntheticAcknowledged === true,
    actionId: typeof body.actionId === 'string' ? body.actionId : '',
  }), { status: 201, headers: noStore }));
}

/** P2 */
export function callInputResponse(request: Request, callId: string): Promise<Response> {
  return guarded(request, async body => Response.json(await phoneService().input(callId, {
    digits: typeof body.digits === 'string' ? body.digits : null,
    speech: typeof body.speech === 'string' ? body.speech : null,
    actionId: typeof body.actionId === 'string' ? body.actionId : '',
  }), { headers: noStore }));
}

/** P3 */
export function hangUpResponse(request: Request, callId: string): Promise<Response> {
  return guarded(request, async () => {
    phoneService().hangUp(callId);
    return new Response(null, { status: 204, headers: noStore });
  });
}
