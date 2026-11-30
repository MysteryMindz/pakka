import { authStore, guard } from '@/server/auth';
import { runAssistant } from '@/server/assistant';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };

/**
 * Staff assistant: `{ text, path }` → `{ reply, actions, provider }`. It prepares actions and changes nothing itself:
 * the screen carries out an action only when the user taps it, through the normal APIs and their checks.
 */
export async function POST(request: Request): Promise<Response> {
  const check = guard(request, { roles: ['doctor', 'nurse', 'desk', 'admin'], action: 'assistant.ask', write: true });
  if ('response' in check) return check.response;
  let body: { text?: unknown; path?: unknown };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: 'Send JSON with the request text.' }, { status: 422, headers: noStore }); }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 500) return Response.json({ error: 'Say or type a request (up to 500 characters).' }, { status: 422, headers: noStore });
  const path = typeof body.path === 'string' && body.path.startsWith('/') && body.path.length <= 200 ? body.path : null;
  const result = await runAssistant(check.user, text, path);
  authStore().audit({ user: check.user, visitId: null, action: 'assistant.ask', result: 'allowed', detail: `actions:${result.actions.map(item => item.kind).join(',') || 'none'};provider:${result.provider}` });
  return Response.json(result, { headers: noStore });
}
