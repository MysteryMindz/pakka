import { authErrorResponse, authStore, sameOrigin, tokenFrom } from '@/server/auth';

export const runtime = 'nodejs';

/** A4: change your own password (also clears "must change password"). */
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return Response.json({ error: 'Cross-site request refused.' }, { status: 403 });
  const session = authStore().session(tokenFrom(request));
  if (!('user' in session)) return Response.json({ error: 'Please log in.', reason: session.reason }, { status: 401 });
  try {
    const body = JSON.parse(await request.text()) as Record<string, unknown>;
    if (typeof body.currentPassword !== 'string' || typeof body.newPassword !== 'string') {
      return Response.json({ error: 'Enter your current and new password.' }, { status: 422 });
    }
    authStore().changePassword(session.user.id, body.currentPassword, body.newPassword);
    authStore().audit({ user: session.user, visitId: null, action: 'auth.password_changed', result: 'allowed' });
    return new Response(null, { status: 204, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return authErrorResponse(error);
  }
}
