import { authErrorResponse, authStore, guard } from '@/server/auth';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

/** A6: the desk links this visit to a returning patient's existing ID (never matched automatically). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['desk', 'admin'], action: 'patient_account.link', visitId: id, write: true });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  try {
    const body = JSON.parse(await request.text()) as Record<string, unknown>;
    if (typeof body.username !== 'string' || !/^P-\d{7}$/i.test(body.username.trim())) {
      return Response.json({ error: 'Enter the patient ID, like P-4821937.' }, { status: 422 });
    }
    return Response.json({ patientAccount: authStore().linkVisitToPatient(id, body.username) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return authErrorResponse(error);
  }
}
