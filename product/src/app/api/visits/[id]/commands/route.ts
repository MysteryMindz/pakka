import { actorRoleMismatch, guard } from '@/server/auth';
import type { StaffRole } from '@/server/auth-store';
import { demoService } from '@/server/demo';
import { commandResponse } from '@/server/http';

export const runtime = 'nodejs';

const staffRoleFor: Record<string, StaffRole> = { doctor: 'doctor', mitra: 'desk' };

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  // Staff commands (doctor, desk) need a login whose role matches. Patient commands (teach-back)
  // are scoped by the patient's visit link once patient sessions (A6) land.
  const peek = await request.clone().json().catch(() => null) as { actorRole?: unknown } | null;
  const staffRole = typeof peek?.actorRole === 'string' ? staffRoleFor[peek.actorRole] : undefined;
  if (staffRole) {
    const check = guard(request, { roles: [staffRole], action: 'visit.command', visitId: id, write: true });
    if ('response' in check) return check.response;
    const mismatch = actorRoleMismatch(check.user, peek?.actorRole);
    if (mismatch) return mismatch;
  }
  return commandResponse(demoService(), id, request);
}
