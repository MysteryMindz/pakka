import { checkConsent } from '@/domain/consent';
import { isNamedError } from '@/server/errors';
import { parseAssistance } from '@/domain/intake';
import { authStore, signInPatient, tokenFrom } from '@/server/auth';
import { dataMode } from '@/server/config';
import { registrationService } from '@/server/registration-demo';
import type { RegistrationReceipt } from '@/server/registration-service';
import { registrationFields, type RegistrationField } from '@/domain/registration';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store' };

/** The signed-in desk, nurse or admin helping at this device (assisted intake), from the login only. */
function staffHelper(request: Request): { id: string; name: string; role: string } | null {
  const session = authStore().session(tokenFrom(request));
  return 'user' in session && ['desk', 'nurse', 'admin'].includes(session.user.role)
    ? { id: session.user.id, name: session.user.name, role: session.user.role } : null;
}

/**
 * Every registration gets a patient account (A6): an ID and a temporary password, returned once.
 * `signIn: true` (patient's own phone only, never a shared kiosk) also signs the patient in. On a staff device it is
 * ignored: signing the patient in would replace the staff member's own login.
 */
function withPatientAccount(request: Request, receipt: RegistrationReceipt, signIn: boolean): Response {
  const name = registrationService().get(receipt.encounterId)?.encounter.facts.find(fact => fact.kind === 'registration_name')?.value ?? 'Patient';
  const patientAccount = authStore().createPatientForVisit(receipt.encounterId, name);
  const staffDevice = staffHelper(request) !== null;
  const cookie = signIn && !staffDevice && patientAccount.temporaryPassword
    ? signInPatient(request, patientAccount.username, patientAccount.temporaryPassword) : null;
  const intake = registrationService().intakeFor(receipt.encounterId);
  return Response.json({ ...receipt, patientAccount, intake, signedIn: Boolean(cookie) },
    { status: 201, headers: { ...headers, ...(cookie ? { 'Set-Cookie': cookie } : {}) } });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length > 6000) throw new Error('Registration response is too large');
    const input: unknown = JSON.parse(text);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid registration');
    const body = input as Record<string, unknown>;
    const actionId = typeof body.actionId === 'string' ? body.actionId : '';
    const syntheticAcknowledged = body.syntheticAcknowledged === true;

    // Voice-turn flow (docs/api-contract.md §7): the server already holds the reviewed answers.
    if (typeof body.sessionId === 'string') {
      const receipt = registrationService().registerSession({ sessionId: body.sessionId, actionId, syntheticAcknowledged });
      return withPatientAccount(request, receipt, body.signIn === true);
    }

    // Original one-shot body, kept for existing screens and tests; it needs consent too.
    if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) throw new Error('Answers required');
    const consent = checkConsent(body.consent, dataMode());
    const assistance = parseAssistance(body.assistance);
    const raw = body.answers as Record<string, unknown>;
    const answers: Partial<Record<RegistrationField, string>> = {};
    for (const field of registrationFields) {
      if (typeof raw[field] !== 'string' || (raw[field] as string).length > 300) throw new Error(`Invalid ${field} answer`);
      answers[field] = raw[field] as string;
    }
    const receipt = registrationService().register({ answers, actionId, syntheticAcknowledged });
    if (!registrationService().consentFor({ encounterId: receipt.encounterId })) {
      registrationService().recordConsent({ encounterId: receipt.encounterId, version: consent.version, language: consent.language,
        recordedBy: staffHelper(request), assistance });
    }
    return withPatientAccount(request, receipt, body.signIn === true);
  } catch (error) {
    if (isNamedError(error, 'ConsentRequired')) return Response.json({ error: error.message, reason: 'consent_required' }, { status: 422, headers });
    if (isNamedError(error, 'SessionNotFound')) return Response.json({ error: error.message }, { status: 404, headers });
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid registration' }, { status: 422, headers });
  }
}
