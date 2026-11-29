import { guard } from '@/server/auth';
import type { BridgeError } from '@/server/bridge-service';
import { isNamedError } from '@/server/errors';
import { bridgeService } from '@/server/providers';

export const runtime = 'nodejs';

/** P6a: the doctor approves the translation of their own non-clinical turn; only then may the patient see it. */
export async function POST(request: Request, context: { params: Promise<{ id: string; turnId: string }> }): Promise<Response> {
  const { id, turnId } = await context.params;
  const check = guard(request, { roles: ['doctor'], action: 'bridge.approve', visitId: id, write: true });
  if ('response' in check) return check.response;
  let actionId = '';
  try {
    const body = JSON.parse(await request.text()) as Record<string, unknown>;
    actionId = typeof body.actionId === 'string' ? body.actionId : '';
  } catch {
    return Response.json({ error: 'Invalid approval' }, { status: 422 });
  }
  if (!/^[A-Za-z0-9-]{8,100}$/.test(actionId)) return Response.json({ error: 'Valid action ID required' }, { status: 422 });
  try {
    return Response.json(bridgeService().approve({ encounterId: id, turnId, actionId, approvedBy: check.user.name }), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isNamedError<BridgeError>(error, 'BridgeError')) return Response.json({ error: error.message }, { status: error.status });
    return Response.json({ error: 'Approval failed' }, { status: 422 });
  }
}
