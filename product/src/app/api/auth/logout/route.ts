import { authStore, clearedCookie, sameOrigin, tokenFrom } from '@/server/auth';

export const runtime = 'nodejs';

/** A2: ends the server session and clears the cookie. Safe when already logged out. */
export function POST(request: Request): Response {
  if (!sameOrigin(request)) return Response.json({ error: 'Cross-site request refused.' }, { status: 403 });
  authStore().logout(tokenFrom(request));
  return new Response(null, { status: 204, headers: { 'Set-Cookie': clearedCookie(request), 'Cache-Control': 'no-store' } });
}
