import { isLanguageCode } from '@/domain/languages';
import { guard } from '@/server/auth';
import { dataMode } from '@/server/config';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

/** Saved questions: the doctor, nurse or admin, or the patient who asked them. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['doctor', 'nurse', 'admin', 'patient'], action: 'care_questions.read', visitId: id });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  return Response.json(demoService().listCareQuestions(id), { headers: { 'Cache-Control': 'no-store' } });
}

/** Asking is for the patient (on their own visit), or a nurse or doctor asking on their behalf. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['patient', 'nurse', 'doctor'], action: 'care_questions.ask', visitId: id, write: true });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('Question request too large');
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid question request');
    const input = parsed as Record<string, unknown>;
    if (dataMode() === 'synthetic' && input.syntheticAcknowledged !== true) throw new Error('Synthetic demonstration only');
    const result = demoService().askCareQuestion({ encounterId: id,
      actionId: typeof input.actionId === 'string' ? input.actionId : '',
      exactText: typeof input.exactText === 'string' ? input.exactText : '',
      language: isLanguageCode(input.language) ? input.language : 'en' });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Question could not be saved' }, { status: 422 });
  }
}
