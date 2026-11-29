import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  try {
    const { id } = await context.params;
    const text = await request.text();
    if (text.length > 1000) throw new Error('Acknowledgment request too large');
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid acknowledgment');
    const input = parsed as Record<string, unknown>;
    const alert = registrationService().acknowledgeSafetyAlert({ id,
      expectedRevision: typeof input.expectedRevision === 'number' ? input.expectedRevision : -1,
      actionId: typeof input.actionId === 'string' ? input.actionId : '',
      reviewer: typeof input.reviewer === 'string' ? input.reviewer : '',
    });
    return Response.json(alert, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Invalid acknowledgment';
    return Response.json({ error: message }, { status: message === 'Alert not found' ? 404 : message.includes('Alert changed') ? 409 : 422 });
  }
}
