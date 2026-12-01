import { guard } from '@/server/auth';
import { indiaDay } from '@/server/registration-service';
import { voiceLogStore } from '@/server/voice-log-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The voice activity log and today's measured numbers: your own, or the whole hospital's for an admin. */
export function GET(request: Request): Response {
  const check = guard(request, { roles: ['doctor', 'nurse', 'desk', 'admin'], action: 'voice_log.read' });
  if ('response' in check) return check.response;
  const day = new URL(request.url).searchParams.get('day');
  const store = voiceLogStore();
  return Response.json({ entries: store.list(check.user, 60), stats: store.stats(check.user, day && /^\d{4}-\d{2}-\d{2}$/.test(day) ? day : indiaDay()),
    scope: check.user.role === 'admin' ? 'hospital' : 'mine' }, { headers: { 'Cache-Control': 'no-store' } });
}
