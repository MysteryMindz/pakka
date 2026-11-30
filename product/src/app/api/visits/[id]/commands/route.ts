import { actorRoleMismatch, guard } from '@/server/auth';
import type { StaffRole } from '@/server/auth-store';
import { demoService } from '@/server/demo';
import { commandResponse } from '@/server/http';
import { automateClaimWorkflow } from '@/server/workflow-automation';

export const runtime = 'nodejs';

const roleFor: Record<string, StaffRole | 'patient'> = { doctor: 'doctor', mitra: 'desk', patient: 'patient' };

/** Every command needs a login whose role matches its actorRole; a patient only on their own visit. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const peek = await request.clone().json().catch(() => null) as { actorRole?: unknown } | null;
  const role = typeof peek?.actorRole === 'string' ? roleFor[peek.actorRole] : undefined;
  if (!role) return Response.json({ error: 'Invalid command envelope' }, { status: 422 });
  const check = guard(request, { roles: [role], action: 'visit.command', visitId: id, write: true });
  if ('response' in check) return check.response;
  const mismatch = actorRoleMismatch(check.user, peek?.actorRole);
  if (mismatch) return mismatch;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  const service = demoService();
  const response = await commandResponse(service, id, request);
  if (response.ok) {
    const snapshot = service.get(id);
    if (snapshot) automateClaimWorkflow(snapshot, check.user);
  }
  return response;
}
