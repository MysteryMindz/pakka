import { guard } from '@/server/auth';
import { TaskError, taskStore } from '@/server/task-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function failure(error: unknown): Response {
  if (error instanceof TaskError) return Response.json({ error: error.message, reason: error.reason }, { status: error.status, headers: { 'Cache-Control': 'no-store' } });
  return Response.json({ error: error instanceof Error ? error.message : 'Task request failed.' }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
}

export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['doctor', 'nurse', 'desk', 'admin'], action: 'tasks.detail' });
  if ('response' in check) return check.response;
  try {
    const task = taskStore().get(id, check.user);
    if (!task) return Response.json({ error: 'Task not found.' }, { status: 404 });
    return Response.json({ task, events: taskStore().events(id, check.user) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  let body: any;
  try { body = await request.json(); } catch { return Response.json({ error: 'Send a JSON status update.' }, { status: 422 }); }
  const check = guard(request, { roles: ['doctor', 'nurse', 'desk', 'admin'], action: 'tasks.update', write: true });
  if ('response' in check) return check.response;
  if (!['acknowledged', 'completed', 'cancelled'].includes(body?.status)) return Response.json({ error: 'Unknown task status.' }, { status: 422 });
  try {
    const task = taskStore().updateStatus(id, body.status, check.user, typeof body.reason === 'string' ? body.reason.trim() : undefined);
    return Response.json({ task }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}
