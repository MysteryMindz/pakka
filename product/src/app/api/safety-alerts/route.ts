import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

export function GET(): Response {
  return Response.json(registrationService().listSafetyAlerts(), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('Alert request too large');
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid alert request');
    const input = parsed as Record<string, unknown>;
    if (input.syntheticAcknowledged !== true) throw new Error('Synthetic demonstration only');
    const alert = registrationService().createSafetyAlert({
      exactText: typeof input.exactText === 'string' ? input.exactText : '',
      actionId: typeof input.actionId === 'string' ? input.actionId : '',
    });
    return Response.json(alert, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid alert request' }, { status: 422 });
  }
}
