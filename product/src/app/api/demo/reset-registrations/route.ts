import { guard } from '@/server/auth';
import { dataMode } from '@/server/config';
import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

/** Deletes every synthetic OPD registration and its visit data. Admin only, synthetic mode only. */
export function POST(request: Request): Response {
  if (dataMode() !== 'synthetic') return Response.json({ error: 'Reset is only available with synthetic data.' }, { status: 404 });
  const check = guard(request, { roles: ['admin'], action: 'demo.reset_registrations', write: true });
  if ('response' in check) return check.response;
  try {
    registrationService().resetSyntheticRegistrations();
    return Response.json({ reset: true }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Reset failed' }, { status: 422 });
  }
}
