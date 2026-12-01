import { guard } from '@/server/auth';
import { voiceLogStore } from '@/server/voice-log-store';

export const runtime = 'nodejs';

/** What happened to a card the assistant prepared: confirmed by voice or by tap, done or failed, and how long it took. */
export async function POST(request: Request): Promise<Response> {
  const check = guard(request, { roles: ['doctor', 'nurse', 'desk', 'admin'], action: 'voice_log.outcome', write: true });
  if ('response' in check) return check.response;
  const body = await request.json().catch(() => null) as { logId?: unknown; kind?: unknown; via?: unknown; ok?: unknown; ms?: unknown } | null;
  if (!body || typeof body.logId !== 'string' || typeof body.kind !== 'string' || (body.via !== 'voice' && body.via !== 'tap')) {
    return Response.json({ error: 'Send logId, kind and via.' }, { status: 422 });
  }
  const saved = voiceLogStore().outcome(body.logId, check.user, { kind: body.kind, via: body.via, ok: body.ok === true, ms: typeof body.ms === 'number' ? body.ms : null });
  return saved ? new Response(null, { status: 204 }) : Response.json({ error: 'Unknown request.' }, { status: 404 });
}
