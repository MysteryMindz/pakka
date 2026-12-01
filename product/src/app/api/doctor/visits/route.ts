import { authStore, guard } from '@/server/auth';
import { demoService } from '@/server/demo';
import { registrationService } from '@/server/registration-demo';
import { indiaDay } from '@/server/registration-service';
import { vitalsService } from '@/server/vitals-http';
import { doctorWorklist } from '@/server/worklist';
import { withEnglish } from '@/server/worklist-english';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** A9a: the doctor's worklist for one day (default today, India time), oldest token first. */
export async function GET(request: Request): Promise<Response> {
  const check = guard(request, { roles: ['doctor', 'admin'], action: 'worklist.read' });
  if ('response' in check) return check.response;
  const day = new URL(request.url).searchParams.get('day') ?? indiaDay();
  if (!/^\d{4}-\d{2}-\d{2}$/.test(day) || Number.isNaN(Date.parse(day))) {
    return Response.json({ error: 'day must be YYYY-MM-DD' }, { status: 422 });
  }
  const visits = await withEnglish(doctorWorklist(registrationService(), demoService(), day, vitalsService()));
  // Each read of the list is audited (it shows patients' names and complaints).
  if (check.user) authStore().audit({ user: check.user, visitId: null, action: 'worklist.read', result: 'allowed' });
  return Response.json({ day, visits }, { headers: { 'Cache-Control': 'no-store' } });
}
