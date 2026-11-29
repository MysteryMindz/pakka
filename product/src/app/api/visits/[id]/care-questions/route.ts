import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  return Response.json(demoService().listCareQuestions(id), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('Question request too large');
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid question request');
    const input = parsed as Record<string, unknown>;
    if (input.syntheticAcknowledged !== true) throw new Error('Synthetic demonstration only');
    const result = demoService().askCareQuestion({ encounterId: id,
      actionId: typeof input.actionId === 'string' ? input.actionId : '',
      exactText: typeof input.exactText === 'string' ? input.exactText : '' });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Question could not be saved' }, { status: 422 });
  }
}
