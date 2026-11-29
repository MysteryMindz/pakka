import { authStore, tokenFrom } from '@/server/auth';
import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A3: who is signed in (any role). Patients also get their visits, newest first. */
export function GET(request: Request): Response {
  const session = authStore().session(tokenFrom(request));
  if (!('user' in session)) return Response.json({ error: 'Please log in.', reason: session.reason }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const { id, username, name, role, mustChangePassword } = session.user;
  const visits = role === 'patient'
    ? authStore().patientVisits(id).flatMap(encounterId => {
      const record = registrationService().get(encounterId);
      return record ? [{ encounterId, token: record.token, day: record.day }] : [];
    })
    : undefined;
  return Response.json({ user: { id, username, name, role, mustChangePassword, ...(visits ? { visits } : {}) } },
    { headers: { 'Cache-Control': 'no-store' } });
}
