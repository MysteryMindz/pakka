import { authStore, guard } from '@/server/auth';
import { Erasure } from '@/server/erasure';

export const runtime = 'nodejs';

const globalErasure = globalThis as typeof globalThis & { pakkaErasure?: Erasure };
function erasure(): Erasure {
  if (!globalErasure.pakkaErasure) globalErasure.pakkaErasure = new Erasure();
  return globalErasure.pakkaErasure;
}

/**
 * A10: erase one visit (a patient's erasure request, subject to the hospital's duty to keep records).
 * Removes every row about the visit; keeps only a tombstone and an audit entry, never patient data.
 */
export async function DELETE(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['admin'], action: 'visit.erase', visitId: id, write: true });
  if ('response' in check) return check.response;
  let reason = '';
  try {
    const body = JSON.parse(await request.text()) as Record<string, unknown>;
    reason = typeof body.reason === 'string' ? body.reason.trim() : '';
  } catch {
    return Response.json({ error: 'Send JSON with a reason.' }, { status: 422 });
  }
  if (reason.length < 5 || reason.length > 500) return Response.json({ error: 'Type a reason of 5 to 500 characters.' }, { status: 422 });
  const result = erasure().eraseVisit(id, `admin ${check.user.id}`, reason);
  if (!result.erased) return Response.json({ error: 'Visit not found' }, { status: 404 });
  authStore().audit({ user: check.user, visitId: id, action: 'visit.erased', result: 'allowed' });
  return Response.json({ visitId: id, erased: true, removedPatientAccount: result.removedPatientAccount }, { headers: { 'Cache-Control': 'no-store' } });
}
