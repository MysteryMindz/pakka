import { parseTaskCommand, visitIdIn } from '@/domain/task-routing';
import { guard } from '@/server/auth';
import { authStore } from '@/server/auth';
import { demoService } from '@/server/demo';
import { dataMode } from '@/server/config';
import { visitIdForMode } from '@/server/visit-ids';
import { TaskError, taskStore } from '@/server/task-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const staffRoles = ['doctor', 'nurse', 'desk', 'admin'] as const;

function failure(error: unknown): Response {
  if (error instanceof TaskError) return Response.json({ error: error.message, reason: error.reason }, { status: error.status, headers: { 'Cache-Control': 'no-store' } });
  return Response.json({ error: error instanceof Error ? error.message : 'Task request failed.' }, { status: 422, headers: { 'Cache-Control': 'no-store' } });
}

export function GET(request: Request): Response {
  const check = guard(request, { roles: staffRoles, action: 'tasks.read' });
  if ('response' in check) return check.response;
  const view = new URL(request.url).searchParams.get('view') ?? 'inbox';
  if (view === 'recipients') {
    const recipients = authStore().listUsers().filter(user => !user.disabled).map(user => ({ id: user.id, username: user.username, name: user.name, role: user.role }));
    return Response.json({ recipients }, { headers: { 'Cache-Control': 'no-store' } });
  }
  if (!['inbox', 'sent', 'all'].includes(view) || (view === 'all' && check.user.role !== 'admin')) return Response.json({ error: 'Unknown task view.' }, { status: 422 });
  try { return Response.json({ tasks: taskStore().list(check.user, view as 'inbox' | 'sent' | 'all') }, { headers: { 'Cache-Control': 'no-store' } }); } catch (error) { return failure(error); }
}

export async function POST(request: Request): Promise<Response> {
  let body: any;
  try { body = await request.json(); } catch { return Response.json({ error: 'Send a JSON task request.' }, { status: 422 }); }
  // The case as typed or spoken ("IPD 001" is the synthetic SYN-IPD-001).
  const typed = typeof body?.encounterId === 'string' ? body.encounterId.trim() : '';
  const encounterId = typed ? visitIdForMode(visitIdIn(typed) ?? typed, dataMode()) : '';
  const check = guard(request, { roles: staffRoles, action: 'tasks.create', visitId: encounterId || null, write: true });
  if ('response' in check) return check.response;
  if (body?.confirmed !== true) return Response.json({ error: 'Review the recipient and message, then confirm before sending.', reason: 'confirmation_required' }, { status: 409 });
  if (!encounterId || !demoService().get(encounterId)) return Response.json({ error: 'Link the task to an existing visit.' }, { status: 404 });
  // "me": a reminder to yourself (set by voice).
  const recipient = authStore().getUser(body?.recipientId === 'me' ? check.user.id : typeof body?.recipientId === 'string' ? body.recipientId : '');
  if (!recipient || recipient.disabled || !staffRoles.includes(recipient.role as (typeof staffRoles)[number])) return Response.json({ error: 'Choose an active staff recipient; the recipient was not guessed.' }, { status: 422 });
  try {
    const staffRecipient = { id: recipient.id, name: recipient.name, role: recipient.role as (typeof staffRoles)[number] };
    // A reminder (set by voice): a task to yourself that Pakka speaks when it falls due, 1 minute to 24 hours ahead.
    const minutes = body?.dueInMinutes;
    if (minutes !== undefined && (!Number.isInteger(minutes) || minutes < 1 || minutes > 1440 || recipient.id !== check.user.id)) {
      return Response.json({ error: 'A reminder is for yourself, 1 minute to 24 hours ahead.' }, { status: 422 });
    }
    const dueAt = minutes === undefined ? null : new Date(Date.now() + minutes * 60_000).toISOString();
    const task = taskStore().create({ actionId: body?.actionId, encounterId, sender: check.user, recipient: staffRecipient,
      title: body?.title, message: body?.message, transcript: body?.transcript, priority: body?.priority, dueAt });
    authStore().audit({ user: check.user, visitId: encounterId, action: 'tasks.create', result: 'allowed', detail: `task:${task.id};recipient:${recipient.id}` });
    return Response.json({ task }, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

// Keep the parser available to the server contract tests and future voice adapters without allowing
// an unconfirmed command to create a task.
export { parseTaskCommand };
