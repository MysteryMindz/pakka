import { authErrorResponse, authStore, guard } from '@/server/auth';

export const runtime = 'nodejs';

/** A6: forgotten patient password. The desk checks identity in person, then gives a new one once. */
export async function POST(request: Request, context: { params: Promise<{ username: string }> }): Promise<Response> {
  const { username } = await context.params;
  const check = guard(request, { roles: ['desk', 'admin'], action: 'patient_account.reset_password', write: true });
  if ('response' in check) return check.response;
  if (!/^P-\d{7}$/i.test(username)) return Response.json({ error: 'No patient with that ID.' }, { status: 404 });
  try {
    return Response.json({ patientAccount: authStore().resetPatientPassword(username) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return authErrorResponse(error);
  }
}
