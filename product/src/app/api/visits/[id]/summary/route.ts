import { authStore, guard } from '@/server/auth';
import { dataMode } from '@/server/config';
import { demoService } from '@/server/demo';
import { registrationService } from '@/server/registration-demo';
import { visitSummary } from '@/server/visit-summary';
import { isVisitIdForMode } from '@/server/visit-ids';
import { vitalsService } from '@/server/vitals-http';

export const runtime = 'nodejs';

/** Pre-visit summary for the doctor (docs/api-contract-summary.md): compiled from the record only. Staff only. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: ['doctor', 'nurse', 'admin'], action: 'visit_summary.read', visitId: id });
  if ('response' in check) return check.response;
  const summary = isVisitIdForMode(id, dataMode())
    ? visitSummary(id, { registration: registrationService(), visits: demoService(), vitals: vitalsService(), auth: authStore() }) : null;
  return summary ? Response.json(summary, { headers: { 'Cache-Control': 'no-store' } })
    : Response.json({ error: 'Visit not found' }, { status: 404, headers: { 'Cache-Control': 'no-store' } });
}
