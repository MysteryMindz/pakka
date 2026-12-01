import { aadhaarValid, CONSENT_HOURS, maskAbha, normalizeAbha, RECORD_TYPES, type RecordType } from '@/domain/abha';
import { authStore, guard, VISIT_READERS } from '@/server/auth';
import { DEMO_OTP, externalRecords, newDemoAbha } from '@/server/abdm-sim';
import { demoService } from '@/server/demo';
import { HealthIdError, healthIdStore } from '@/server/health-id-store';
import { visitLabel } from '@/server/visit-label';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };
type Context = { params: Promise<{ id: string }> };
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: noStore });

/**
 * SIMULATED ABHA and consent (domain/abha.ts). GET: the link, the consent requests and, with `?records=1`, the records
 * the signed-in person may see now (only under a consent the patient granted to them, until it ends).
 */
export async function GET(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  const wantsRecords = new URL(request.url).searchParams.get('records') === '1';
  const check = guard(request, { roles: wantsRecords ? ['doctor', 'nurse'] : VISIT_READERS, action: wantsRecords ? 'abha.records_view' : 'abha.read', visitId: id });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return fail(404, 'Visit not found.');
  const store = healthIdStore();
  const link = store.link(id);
  if (!wantsRecords) {
    return Response.json({ simulated: true, link: link ? { abha: link.abha, masked: maskAbha(link.abha), address: link.address, method: link.method, linkedAt: link.linkedAt } : null,
      consents: store.consents(id).map(({ abha: _abha, ...rest }) => rest), recordTypes: RECORD_TYPES, hours: CONSENT_HOURS }, { headers: noStore });
  }
  const grant = link ? store.activeGrant(id, check.user.id) : null;
  if (!link || !grant) return fail(403, 'The patient has not allowed you to see their records. Send a request and ask them.');
  const here = store.otherVisits(link.abha, id).map(other => {
    const facts = demoService().get(other)?.encounter.facts ?? [];
    const field = (name: string) => facts.findLast(fact => fact.kind === `registration_${name}`)?.value ?? null;
    return { encounterId: other, token: visitLabel(other)?.token ?? null, problem: field('problem'), duration: field('duration') };
  });
  authStore().audit({ user: check.user, visitId: id, action: 'abha.records_view', result: 'allowed', detail: `consent:${grant.id}` });
  return Response.json({ simulated: true, consentId: grant.id, until: grant.expiresAt, types: grant.types, external: externalRecords(link.abha, grant.types), thisHospital: here }, { headers: noStore });
}

export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  const body = await request.json().catch(() => null) as Record<string, unknown> | null;
  const action = typeof body?.action === 'string' ? body.action : '';
  const writers: Record<string, readonly ('doctor' | 'nurse' | 'desk' | 'admin' | 'patient')[]> = {
    link: ['desk', 'nurse', 'doctor', 'admin', 'patient'], send_otp: ['desk', 'nurse', 'admin', 'patient'], create: ['desk', 'nurse', 'admin', 'patient'],
    request: ['doctor', 'nurse'], decide: ['patient', 'desk', 'nurse', 'doctor'], revoke: ['patient', 'doctor', 'nurse', 'admin'],
  };
  if (!body || !writers[action]) return fail(422, 'Unknown action.');
  const check = guard(request, { roles: writers[action], action: `abha.${action}`, visitId: id, write: true });
  if ('response' in check) return check.response;
  const snapshot = demoService().get(id);
  if (!snapshot) return fail(404, 'Visit not found.');
  const store = healthIdStore();
  const user = check.user;
  const audit = (detail: string) => authStore().audit({ user, visitId: id, action: `abha.${action}`, result: 'allowed', detail });
  try {
    if (action === 'link') {
      const abha = normalizeAbha(String(body.abha ?? ''));
      if (!abha) return fail(422, 'An ABHA number has 14 digits, for example 91-1234-5678-9012.');
      const link = store.setLink({ encounterId: id, abha, address: null, method: 'existing', by: user.name });
      audit('method:existing');
      return Response.json({ link: { masked: maskAbha(link.abha), method: link.method } }, { headers: noStore });
    }
    if (action === 'send_otp' || action === 'create') {
      // The Aadhaar number is checked and then dropped: it is never stored, logged or sent back.
      if (!aadhaarValid(String(body.aadhaar ?? ''))) return fail(422, 'That Aadhaar number is not valid. Check the 12 digits.');
      if (action === 'send_otp') { audit('otp:demo'); return Response.json({ sent: true, demoOtp: DEMO_OTP, note: 'Simulated: no SMS is sent. Use the code shown.' }, { headers: noStore }); }
      if (String(body.otp ?? '').trim() !== DEMO_OTP) return fail(422, 'The OTP does not match.');
      const name = snapshot.encounter.facts.findLast(fact => fact.kind === 'registration_name')?.value ?? null;
      const created = newDemoAbha(name);
      const link = store.setLink({ encounterId: id, abha: created.abha, address: created.address, method: 'created_with_aadhaar_otp', by: user.name });
      audit('method:created_with_aadhaar_otp');
      return Response.json({ link: { abha: link.abha, masked: maskAbha(link.abha), address: link.address, method: link.method } }, { status: 201, headers: noStore });
    }
    if (action === 'request') {
      const link = store.link(id);
      if (!link) return fail(409, 'Link the patient’s ABHA first.');
      const types = (Array.isArray(body.types) ? body.types : RECORD_TYPES).filter((type): type is RecordType => (RECORD_TYPES as unknown[]).includes(type));
      const hours = (CONSENT_HOURS as readonly number[]).includes(Number(body.hours)) ? Number(body.hours) : 24;
      const purpose = typeof body.purpose === 'string' && body.purpose.trim() ? body.purpose.trim().slice(0, 200) : 'Treatment at this visit';
      if (!types.length) return fail(422, 'Choose at least one kind of record.');
      const consent = store.request({ encounterId: id, abha: link.abha, requester: { id: user.id, name: user.name, role: user.role }, purpose, types, hours });
      audit(`consent:${consent.id};hours:${hours};types:${types.join('+')}`);
      return Response.json({ consent }, { status: 201, headers: noStore });
    }
    const consentId = typeof body.consentId === 'string' ? body.consentId : '';
    const consent = store.consent(consentId);
    if (!consent || consent.encounterId !== id) return fail(404, 'Consent request not found.');
    if (action === 'decide') {
      const decision = body.decision === 'grant' ? 'granted' : body.decision === 'deny' ? 'denied' : null;
      if (!decision) return fail(422, 'Say yes or no.');
      const words = typeof body.words === 'string' && body.words.trim() ? body.words.trim().slice(0, 300) : null;
      // The patient decides. Staff may hold the device for a patient in front of them, but never answer their own
      // request, and an assisted answer keeps the patient's own spoken words.
      if (user.role !== 'patient') {
        if (consent.requester.id === user.id) return fail(403, 'You asked for these records, so the patient (or another staff member helping them) must answer.');
        if (!words) return fail(422, 'Record what the patient said.');
      }
      const via = user.role === 'patient' ? (words ? 'patient_voice' : 'patient_tap') : 'assisted';
      const decided = store.decide(consentId, { decision, via, words, assistedBy: user.role === 'patient' ? null : user.name });
      audit(`consent:${consentId};decision:${decision};via:${via}`);
      return Response.json({ consent: decided }, { headers: noStore });
    }
    if (user.role !== 'patient' && user.role !== 'admin' && consent.requester.id !== user.id) return fail(403, 'Only the patient or the person who asked can withdraw this.');
    const revoked = store.revoke(consentId);
    audit(`consent:${consentId};revoked`);
    return Response.json({ consent: revoked }, { headers: noStore });
  } catch (error) {
    if (error instanceof HealthIdError) return fail(error.status, error.message);
    throw error;
  }
}
