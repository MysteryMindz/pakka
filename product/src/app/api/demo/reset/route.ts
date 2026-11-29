import { guard } from '@/server/auth';
import { dataMode } from '@/server/config';
import { demoService, DEMO_ID } from '@/server/demo';

export const runtime = 'nodejs';

/** Resets the synthetic inpatient case. Admin only, and never outside synthetic mode. */
export function POST(request: Request): Response {
  if (dataMode() !== 'synthetic') return Response.json({ error: 'Reset is only available with synthetic data.' }, { status: 404 });
  const check = guard(request, { roles: ['admin'], action: 'demo.reset_case', visitId: DEMO_ID, write: true });
  if ('response' in check) return check.response;
  try {
    return Response.json(demoService().resetSyntheticCase(DEMO_ID), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Reset failed' }, { status: 422 });
  }
}
