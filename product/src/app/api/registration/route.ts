import { registrationService } from '@/server/registration-demo';
import { registrationFields, type RegistrationField } from '@/domain/registration';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length > 6000) throw new Error('Registration response is too large');
    const input: unknown = JSON.parse(text);
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new Error('Invalid registration');
    const body = input as Record<string, unknown>;
    if (!body.answers || typeof body.answers !== 'object' || Array.isArray(body.answers)) throw new Error('Answers required');
    const raw = body.answers as Record<string, unknown>;
    const answers: Partial<Record<RegistrationField, string>> = {};
    for (const field of registrationFields) {
      if (typeof raw[field] !== 'string' || (raw[field] as string).length > 300) throw new Error(`Invalid ${field} answer`);
      answers[field] = raw[field] as string;
    }
    const receipt = registrationService().register({ answers,
      actionId: typeof body.actionId === 'string' ? body.actionId : '',
      syntheticAcknowledged: body.syntheticAcknowledged === true });
    return Response.json(receipt, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid registration' }, { status: 422 });
  }
}
