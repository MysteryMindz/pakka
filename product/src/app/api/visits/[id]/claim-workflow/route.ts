import { guard } from '@/server/auth';
import { demoService } from '@/server/demo';
import { runClaimWorkflow } from '@/server/workflow-automation';

export const runtime = 'nodejs';
const noStore = { 'Cache-Control': 'no-store' };

/**
 * The desk explicitly hands the case's current step to the responsible person's task inbox (for example, the focused
 * question to the doctor). Reading a case never creates tasks; only this call and saved clinical changes do.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['desk', 'admin'], action: 'claim.workflow', visitId: id, write: true });
  if ('response' in check) return check.response;
  const snapshot = demoService().get(id);
  if (!snapshot) return Response.json({ error: 'Visit not found' }, { status: 404, headers: noStore });
  try {
    return Response.json(runClaimWorkflow(snapshot, check.user), { headers: noStore });
  } catch {
    return Response.json({ error: 'The handoff could not be sent. The case is unchanged; try again or send a task by hand.' }, { status: 500, headers: noStore });
  }
}
