import { randomUUID } from 'node:crypto';
import { FOLLOWUP_QUESTIONS, followupLine, followupSummary, readFollowupAnswer, type FollowupQuestion } from '@/domain/followup-call';
import { isLanguageCode, type LanguageCode } from '@/domain/languages';
import { authStore, guard } from '@/server/auth';
import { careTeamStore } from '@/server/care-team-store';
import { demoService } from '@/server/demo';
import { registrationService } from '@/server/registration-demo';
import { taskStore } from '@/server/task-store';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };
type Context = { params: Promise<{ id: string }> };
const STAFF = ['nurse', 'doctor', 'desk', 'admin'] as const;

/** The patient's registration language, so the call speaks to them in it. */
function patientLanguage(id: string): LanguageCode {
  const value = demoService().get(id)?.encounter.facts.findLast(fact => fact.kind === 'registration_language')?.value
    ?? registrationService().get(id)?.language;
  return value && isLanguageCode(value) ? value : 'en';
}

/** The call's script in the patient's language: intro, the three questions, and both closings. */
export async function GET(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: STAFF, action: 'followup.read', visitId: id });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found.' }, { status: 404, headers: noStore });
  const language = patientLanguage(id);
  return Response.json({ language, intro: followupLine('intro', language), questions: FOLLOWUP_QUESTIONS.map(question => ({ id: question, say: followupLine(question, language) })),
    closing: followupLine('closing', language), closingUrgent: followupLine('closingUrgent', language) }, { headers: noStore });
}

/**
 * `{ question, exactText, actionId }`: one answer, read at once (danger words alert the nurse now).
 * `{ finish: true, answers: [...] }`: the end of the call; a summary task goes to the treating doctor if one is assigned,
 * else to the person who ran the call.
 */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: STAFF, action: 'followup.answer', visitId: id, write: true });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found.' }, { status: 404, headers: noStore });
  const body = await request.json().catch(() => null) as { question?: unknown; exactText?: unknown; actionId?: unknown; finish?: unknown; answers?: unknown } | null;
  if (!body) return Response.json({ error: 'Send JSON.' }, { status: 422, headers: noStore });
  const isQuestion = (value: unknown): value is FollowupQuestion => typeof value === 'string' && (FOLLOWUP_QUESTIONS as string[]).includes(value);

  if (body.finish === true) {
    const answers = Array.isArray(body.answers) ? body.answers.slice(0, 3).flatMap(item => {
      const answer = item as { question?: unknown; exactText?: unknown };
      return isQuestion(answer.question) && typeof answer.exactText === 'string' && answer.exactText.trim() ? [{ question: answer.question, exactText: answer.exactText.trim().slice(0, 500) }] : [];
    }) : [];
    if (!answers.length) return Response.json({ error: 'No answers to send.' }, { status: 422, headers: noStore });
    const summary = followupSummary(id.replace(/^SYN-/, ''), answers);
    const doctor = careTeamStore().current(id).doctor;
    const recipient = doctor ? authStore().getUser(doctor.id) : null;
    const to = recipient && !recipient.disabled ? { id: recipient.id, name: recipient.name, role: recipient.role as typeof STAFF[number] }
      : { id: check.user.id, name: check.user.name, role: check.user.role as typeof STAFF[number] };
    const task = taskStore().create({ actionId: typeof body.actionId === 'string' && body.actionId.length <= 100 ? body.actionId : randomUUID(), encounterId: id, sender: check.user,
      recipient: to, title: summary.title.slice(0, 160), message: summary.message, transcript: answers.map(answer => answer.exactText).join(' | '), priority: summary.urgent ? 'urgent' : 'normal', source: 'workflow' });
    authStore().audit({ user: check.user, visitId: id, action: 'followup.finish', result: 'allowed', detail: `task:${task.id}` });
    return Response.json({ summary, task: { id: task.id, recipient: task.recipient.name } }, { status: 201, headers: noStore });
  }

  if (!isQuestion(body.question) || typeof body.exactText !== 'string' || !body.exactText.trim() || body.exactText.length > 500) {
    return Response.json({ error: 'Send the question and the words said.' }, { status: 422, headers: noStore });
  }
  const read = readFollowupAnswer(body.question, body.exactText);
  let alertId: string | null = null;
  if (read.flag === 'urgent') {
    alertId = registrationService().createSafetyAlert({ exactText: body.exactText.trim(), encounterId: id,
      actionId: typeof body.actionId === 'string' && /^[A-Za-z0-9-]{8,100}$/.test(body.actionId) ? body.actionId : randomUUID() }).id;
  }
  return Response.json({ ...read, alertId }, { headers: noStore });
}
