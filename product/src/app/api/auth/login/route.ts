import { authErrorResponse, authStore, clientKey, sameOrigin, sessionCookie } from '@/server/auth';

export const runtime = 'nodejs';

/** A1: staff login. Sets the session cookie; the token is never in the body. */
export async function POST(request: Request): Promise<Response> {
  if (!sameOrigin(request)) return Response.json({ error: 'Cross-site request refused.' }, { status: 403 });
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('Login request is too large');
    const body = JSON.parse(text) as Record<string, unknown>;
    if (typeof body.username !== 'string' || typeof body.password !== 'string' || !body.username || !body.password) {
      return Response.json({ error: 'Enter your username and password.' }, { status: 422 });
    }
    const { token, user } = authStore().login(body.username, body.password, clientKey(request));
    return Response.json({ user: { id: user.id, username: user.username, name: user.name, role: user.role, mustChangePassword: user.mustChangePassword } },
      { headers: { 'Set-Cookie': sessionCookie(request, token), 'Cache-Control': 'no-store' } });
  } catch (error) {
    return authErrorResponse(error);
  }
}
