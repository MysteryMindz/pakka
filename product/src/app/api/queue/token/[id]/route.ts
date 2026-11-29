import { guard, VISIT_READERS } from '@/server/auth';
import { dataMode } from '@/server/config';
import { isOpdVisitId, isVisitIdForMode } from '@/server/visit-ids';
import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

/** Token, room and place in the queue: staff, or the patient whose visit this is. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: VISIT_READERS, action: 'token.read', visitId: id });
  if ('response' in check) return check.response;
  if (!isOpdVisitId(id) || !isVisitIdForMode(id, dataMode())) return Response.json({ error: 'Token not found' }, { status: 404 });
  const status = registrationService().tokenStatus(id);
  return status ? Response.json(status, { headers: { 'Cache-Control': 'no-store' } })
    : Response.json({ error: 'Token not found' }, { status: 404 });
}
