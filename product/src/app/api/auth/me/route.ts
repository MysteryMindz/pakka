import { authStore, tokenFrom } from '@/server/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A3: the signed-in staff user, or 401 with the reason. */
export function GET(request: Request): Response {
  const session = authStore().session(tokenFrom(request));
  if (!('user' in session)) return Response.json({ error: 'Please log in.', reason: session.reason }, { status: 401, headers: { 'Cache-Control': 'no-store' } });
  const { id, name, role, mustChangePassword } = session.user;
  return Response.json({ user: { id, name, role, mustChangePassword } }, { headers: { 'Cache-Control': 'no-store' } });
}
