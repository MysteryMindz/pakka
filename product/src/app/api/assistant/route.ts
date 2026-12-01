import { authStore, guard } from '@/server/auth';
import { runAssistant, type AssistantMemory } from '@/server/assistant';
import { voiceLogStore } from '@/server/voice-log-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };

/**
 * Staff assistant: `{ text, path, memory?, input?, language? }` → `{ reply, actions, provider, memory, logId }`.
 * It prepares actions and changes nothing itself: the screen carries out an action only when the user confirms it
 * (a tap, or a spoken yes after Pakka reads the card back), through the normal APIs and their checks.
 * `memory` is what the screen remembers from the last answer; it is checked again here like anything else sent.
 */
export async function POST(request: Request): Promise<Response> {
  const check = guard(request, { roles: ['doctor', 'nurse', 'desk', 'admin'], action: 'assistant.ask', write: true });
  if ('response' in check) return check.response;
  let body: { text?: unknown; path?: unknown; memory?: unknown; input?: unknown; language?: unknown };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: 'Send JSON with the request text.' }, { status: 422, headers: noStore }); }
  const text = typeof body.text === 'string' ? body.text.trim() : '';
  if (!text || text.length > 500) return Response.json({ error: 'Say or type a request (up to 500 characters).' }, { status: 422, headers: noStore });
  const path = typeof body.path === 'string' && body.path.startsWith('/') && body.path.length <= 200 ? body.path : null;
  const memory = body.memory && typeof body.memory === 'object' && !Array.isArray(body.memory) && JSON.stringify(body.memory).length <= 6000 ? body.memory as AssistantMemory : {};
  const input = body.input === 'voice' ? 'voice' : 'typed';
  const language = typeof body.language === 'string' && /^[a-z]{2}$/.test(body.language) ? body.language : 'en';
  const started = Date.now();
  const result = await runAssistant(check.user, text, path, memory);
  const logId = voiceLogStore().record({ user: check.user, input, language, heard: text, reply: result.reply, encounterId: result.memory.visitId,
    prepared: result.actions.map(item => item.kind), provider: result.provider, replyMs: Date.now() - started });
  authStore().audit({ user: check.user, visitId: null, action: 'assistant.ask', result: 'allowed', detail: `actions:${result.actions.map(item => item.kind).join(',') || 'none'};provider:${result.provider};input:${input}` });
  return Response.json({ ...result, logId }, { headers: noStore });
}
