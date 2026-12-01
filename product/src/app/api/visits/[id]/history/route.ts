import { authStore, guard, VISIT_READERS } from '@/server/auth';
import { patientHistory } from '@/server/patient-history';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** One patient's history across their linked visits, trimmed to what the reader's role may see. Read-only, audited. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: VISIT_READERS, action: 'history.read', visitId: id });
  if ('response' in check) return check.response;
  const history = patientHistory(id, check.user);
  if (!history) return Response.json({ error: 'Visit not found.' }, { status: 404 });
  authStore().audit({ user: check.user, visitId: id, action: 'history.read', result: 'allowed', detail: `visits:${history.visits.length};scope:${history.scope}` });
  return Response.json(history, { headers: { 'Cache-Control': 'no-store' } });
}
