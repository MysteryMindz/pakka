// Nurse vitals endpoints (B10, docs/api-contract-vitals.md V2–V6).
import { parseVitals, rangesApply, type VitalKind } from '../domain/vitals';
import { registrationService } from './registration-demo';
import { authStore, guard } from './auth';
import type { SessionUser } from './auth-store';
import { dataMode } from './config';
import { demoService } from './demo';
import { isVisitIdForMode } from './visit-ids';
import { isNamedError } from './errors';
import { VitalsService, type VitalsRecord, type VitalsRefusal } from './vitals-service';

const noStore = { 'Cache-Control': 'no-store' };
const VITAL_NAMES: Record<VitalKind, string> = {
  bp: 'BP', pulse: 'pulse', temperature: 'temperature', spo2: 'SpO2', rr: 'breathing rate', weight: 'weight', height: 'height', sugar: 'blood sugar',
};
const RECORDERS = ['nurse', 'doctor'] as const;
const READERS = ['doctor', 'nurse', 'admin', 'patient'] as const;

const globalVitals = globalThis as typeof globalThis & { pakkaVitalsService?: VitalsService };
export function vitalsService(): VitalsService {
  if (!globalVitals.pakkaVitalsService) globalVitals.pakkaVitalsService = new VitalsService();
  return globalVitals.pakkaVitalsService;
}

const error = (status: number, message: string, extra: Record<string, unknown> = {}) =>
  Response.json({ error: message, ...extra }, { status, headers: noStore });

/** The visit's registered age, or null (no adult ranges are applied then). */
export function visitAge(id: string): number | null {
  const value = demoService().get(id)?.encounter.facts.findLast(fact => fact.kind === 'registration_age')?.value;
  const age = value === undefined ? NaN : Number(value);
  return Number.isInteger(age) ? age : null;
}

function visitExists(id: string): boolean {
  return isVisitIdForMode(id, dataMode()) && Boolean(demoService().get(id));
}

async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  const text = await request.text();
  if (text.length > 8000) return null;
  try {
    const body: unknown = JSON.parse(text);
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch {
    return null;
  }
}

const recorder = (user: SessionUser) => ({ name: user.name, role: user.role });

/**
 * Automation (B10): urgent readings reach the nurse and doctor alert list at once. One alert per record; a replayed
 * save finds the same alert by its action ID. The alert text is written here from the saved readings.
 */
export function raiseUrgentVitalsAlert(id: string, record: VitalsRecord) {
  const urgent = record.readings.filter(reading => reading.flag === 'urgent');
  return urgent.length ? registrationService().createVitalsAlert({ encounterId: id, actionId: `vitals-${record.id}`,
    text: `Urgent vitals, tell the doctor now: ${urgent.map(reading => `${VITAL_NAMES[reading.kind]} ${reading.value} ${reading.unit}`).join(', ')}. Recorded by ${record.recordedBy.name}.` }) : null;
}
const exactTextOf = (body: Record<string, unknown>) =>
  typeof body.exactText === 'string' && body.exactText.trim() && body.exactText.length <= 500 ? body.exactText.trim() : null;

function failure(caught: unknown): Response {
  if (isNamedError<VitalsRefusal>(caught, 'VitalsRefusal')) return error(caught.status, caught.message, { reason: caught.reason, ...caught.details });
  throw caught;
}

/** V2: writes nothing. */
export async function parseResponse(request: Request, id: string): Promise<Response> {
  const check = guard(request, { roles: RECORDERS, action: 'vitals.parse', visitId: id, write: true });
  if ('response' in check) return check.response;
  const body = await jsonBody(request);
  const exactText = body && exactTextOf(body);
  if (!exactText) return error(422, 'exactText is required (up to 500 characters).');
  if (!visitExists(id)) return error(404, 'Visit not found.');
  return Response.json(parseVitals(exactText, visitAge(id)), { headers: noStore });
}

/** V3 */
export async function saveResponse(request: Request, id: string): Promise<Response> {
  const check = guard(request, { roles: RECORDERS, action: 'vitals.write', visitId: id, write: true });
  if ('response' in check) return check.response;
  const body = await jsonBody(request);
  const exactText = body && exactTextOf(body);
  if (!body || !exactText || typeof body.actionId !== 'string') return error(422, 'exactText, readings and actionId are required.');
  if (!visitExists(id)) return error(404, 'Visit not found.');
  const age = visitAge(id);
  try {
    const { record, created } = vitalsService().save({ encounterId: id, exactText, readings: body.readings, actionId: body.actionId, age, by: recorder(check.user) });
    if (created) {
      authStore().audit({ user: check.user, visitId: id, action: 'vitals.saved', result: 'allowed',
        detail: JSON.stringify({ kinds: record.readings.map(reading => reading.kind) }) });
    }
    const alert = raiseUrgentVitalsAlert(id, record);
    return Response.json({ record, latest: vitalsService().view(id, rangesApply(age)), alertId: alert?.id ?? null }, { status: 201, headers: noStore });
  } catch (caught) {
    return failure(caught);
  }
}

/** V4 */
export function readResponse(request: Request, id: string): Response {
  const check = guard(request, { roles: READERS, action: 'vitals.read', visitId: id });
  if ('response' in check) return check.response;
  if (!visitExists(id)) return error(404, 'Visit not found.');
  return Response.json(vitalsService().view(id, rangesApply(visitAge(id))), { headers: noStore });
}

/** V5 */
export async function withdrawResponse(request: Request, id: string, recordId: string): Promise<Response> {
  const check = guard(request, { roles: RECORDERS, action: 'vitals.write', visitId: id, write: true });
  if ('response' in check) return check.response;
  const body = await jsonBody(request);
  if (!body || typeof body.reason !== 'string') return error(422, 'reason is required.');
  if (!visitExists(id)) return error(404, 'Visit not found.');
  try {
    const record = vitalsService().withdraw({ encounterId: id, recordId, reason: body.reason, by: recorder(check.user) });
    authStore().audit({ user: check.user, visitId: id, action: 'vitals.withdrawn', result: 'allowed', detail: JSON.stringify({ recordId }) });
    return Response.json(record, { headers: noStore });
  } catch (caught) {
    return failure(caught);
  }
}
