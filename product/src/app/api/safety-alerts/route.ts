import { staffEnglish } from '@/server/worklist-english';
import { guard } from '@/server/auth';
import { dataMode } from '@/server/config';
import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

/** Alerts hold the patient's own words, so only clinical staff may read them. */
export function GET(request: Request): Response {
  const check = guard(request, { roles: ['nurse', 'doctor', 'admin'], action: 'safety_alert.list' });
  if ('response' in check) return check.response;
  // The patient's exact words stay as they were said; staff also get English (AI if already made, else the word list).
  return Response.json(registrationService().listSafetyAlerts().map(alert => ({ ...alert, english: staffEnglish(alert.exactText, 'text') })), { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('Alert request too large');
    const parsed: unknown = JSON.parse(text);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('Invalid alert request');
    const input = parsed as Record<string, unknown>;
    if (dataMode() === 'synthetic' && input.syntheticAcknowledged !== true) throw new Error('Synthetic demonstration only');
    const alert = registrationService().createSafetyAlert({
      exactText: typeof input.exactText === 'string' ? input.exactText : '',
      actionId: typeof input.actionId === 'string' ? input.actionId : '',
    });
    return Response.json(alert, { status: 201, headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid alert request' }, { status: 422 });
  }
}
