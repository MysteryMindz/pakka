import { actorRoleMismatch, guard } from '@/server/auth';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store' };

/** P2: doctor's notes → proposed care items and dose guard. Writes nothing. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['doctor'], action: 'care_plan.structure', visitId: id, write: true });
  if ('response' in check) return check.response;
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 6000) throw new Error('Notes request is too large');
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid notes request');
    body = parsed as Record<string, unknown>;
    if (typeof body.notesText !== 'string') throw new Error('notesText is required');
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid notes request' }, { status: 422, headers });
  }
  const mismatch = actorRoleMismatch(check.user, body.actorRole);
  if (mismatch) return mismatch;
  try {
    const view = demoService().structureCarePlan(id, {
      actorRole: check.user?.role === 'doctor' || body.actorRole === 'doctor' ? 'doctor' : 'patient',
      notesText: body.notesText as string,
      language: typeof body.language === 'string' ? body.language : 'en',
    });
    return Response.json(view, { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Could not structure notes';
    return Response.json({ error: message }, { status: message === 'Visit not found' ? 404 : 422, headers });
  }
}
