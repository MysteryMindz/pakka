import { guard } from '@/server/auth';
import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  // Every staff role offered the queue's Call next control may perform this operational handoff.
  const check = guard(request, { roles: ['nurse', 'doctor', 'desk', 'admin'], action: 'queue.call_next', write: true });
  if ('response' in check) return check.response;
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('Queue action too large');
    const value: unknown = JSON.parse(text);
    if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('Invalid queue action');
    const body = value as Record<string, unknown>;
    const item = registrationService().callNext({
      departmentCode: typeof body.departmentCode === 'string' ? body.departmentCode : '',
      expectedRevision: typeof body.expectedRevision === 'number' ? body.expectedRevision : -1,
      actionId: typeof body.actionId === 'string' ? body.actionId : '',
    });
    return Response.json(item, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid queue action';
    return Response.json({ error: message }, { status: message.includes('Queue changed') ? 409 : 422 });
  }
}
