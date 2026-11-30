import { guard } from '@/server/auth';
import { demoService } from '@/server/demo';
import { isNamedError } from '@/server/errors';
import type { RevisionConflict } from '@/server/visit-service';
import { automateClaimWorkflow } from '@/server/workflow-automation';

export const runtime = 'nodejs';
const noStore = { 'Cache-Control': 'no-store' };

/**
 * `{ ruleId, expectedRevision, actionId }`, desk or admin. Chooses or changes the case's illustrative claim package.
 * Pakka never picks one from dictation. A change marks any prepared pack out of date and is audited.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['desk', 'admin'], action: 'claim.package_select', visitId: id, write: true });
  if ('response' in check) return check.response;
  let body: { ruleId?: unknown; expectedRevision?: unknown; actionId?: unknown };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: 'Send a JSON package choice.' }, { status: 422, headers: noStore }); }
  const service = demoService();
  if (!service.get(id)) return Response.json({ error: 'Visit not found' }, { status: 404, headers: noStore });
  try {
    if (typeof body.ruleId !== 'string' || !Number.isSafeInteger(body.expectedRevision) || typeof body.actionId !== 'string') throw new Error('ruleId, expectedRevision and actionId are required');
    const result = service.selectClaimPackage({ encounterId: id, expectedRevision: body.expectedRevision as number, actionId: body.actionId,
      ruleId: body.ruleId, by: { name: check.user.name, role: check.user.role } });
    const snapshot = service.get(id);
    if (snapshot) automateClaimWorkflow(snapshot, check.user);
    return Response.json(result, { headers: noStore });
  } catch (error) {
    if (isNamedError<RevisionConflict>(error, 'RevisionConflict')) return Response.json({ error: 'Visit changed; refresh and review', currentRevision: error.currentRevision }, { status: 409, headers: noStore });
    return Response.json({ error: error instanceof Error ? error.message : 'Package choice failed' }, { status: 422, headers: noStore });
  }
}
