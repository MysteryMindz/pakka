import { guard } from '@/server/auth';
import { dashboardFor } from '@/server/dashboard';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** "Today" for the signed-in staff member: done and still to do, built from the record. Read-only. */
export function GET(request: Request): Response {
  const check = guard(request, { roles: ['doctor', 'nurse', 'desk', 'admin'], action: 'dashboard.read' });
  if ('response' in check) return check.response;
  return Response.json(dashboardFor(check.user), { headers: { 'Cache-Control': 'no-store' } });
}
