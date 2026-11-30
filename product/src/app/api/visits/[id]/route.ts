import { guard, VISIT_READERS } from '@/server/auth';
import { demoService } from '@/server/demo';
import { getVisitResponse } from '@/server/http';

export const runtime = 'nodejs';

/** Staff, or the patient whose visit this is. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const check = guard(request, { roles: VISIT_READERS, action: 'visit.read', visitId: id });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  // Reading a case never creates tasks. Handoffs come from saved changes or the desk's explicit claim-workflow call.
  return getVisitResponse(demoService(), id);
}
