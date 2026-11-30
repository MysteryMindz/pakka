import { authStore, guard } from '@/server/auth';
import type { SessionUser } from '@/server/auth-store';
import { assignmentAllowed, careTeamRoles, careTeamStore, type CareTeamRole } from '@/server/care-team-store';
import { demoService } from '@/server/demo';
import { taskStore } from '@/server/task-store';
import { automateClaimWorkflow } from '@/server/workflow-automation';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
const noStore = { 'Cache-Control': 'no-store' };
const staff = ['doctor', 'nurse', 'desk', 'admin'] as const;
type Permission = 'any' | 'self' | 'none';

function permissions(user: SessionUser): Record<CareTeamRole, Permission> {
  if (user.role === 'admin') return { doctor: 'any', desk: 'any' };
  if (user.role === 'nurse') return { doctor: 'any', desk: 'none' };
  if (user.role === 'desk') return { doctor: 'any', desk: 'self' };
  if (user.role === 'doctor') return { doctor: 'self', desk: 'none' };
  return { doctor: 'none', desk: 'none' };
}

function view(id: string, user: SessionUser) {
  const active = authStore().listUsers().filter(account => !account.disabled);
  const candidates = Object.fromEntries(careTeamRoles.map(role => [role,
    active.filter(account => account.role === role).map(account => ({ id: account.id, name: account.name }))])) as Record<CareTeamRole, { id: string; name: string }[]>;
  return { encounterId: id, team: careTeamStore().current(id), history: careTeamStore().history(id).slice(0, 10), candidates, can: permissions(user) };
}

/** The case's care team: who handoffs for this visit go to. Any staff member on the case can see it. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: staff, action: 'care_team.read', visitId: id });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404, headers: noStore });
  return Response.json(view(id, check.user), { headers: noStore });
}

/**
 * `{ role: "doctor" | "desk", userId: string | null }`. Assigns, reassigns or removes one named person. It never changes
 * the clinical record; open automatic tasks for that role move to the new person, and the current step is handed over.
 */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const check = guard(request, { roles: staff, action: 'care_team.assign', visitId: id, write: true });
  if ('response' in check) return check.response;
  const snapshot = demoService().get(id);
  if (!snapshot) return Response.json({ error: 'Visit not found' }, { status: 404, headers: noStore });
  let body: { role?: unknown; userId?: unknown };
  try { body = await request.json() as typeof body; } catch { return Response.json({ error: 'Send a JSON assignment.' }, { status: 422, headers: noStore }); }
  const role = body.role;
  if (role !== 'doctor' && role !== 'desk') return Response.json({ error: 'Assign a treating doctor or an Ayushman Mitra.' }, { status: 422, headers: noStore });
  const userId = typeof body.userId === 'string' && body.userId ? body.userId : null;
  const store = careTeamStore();
  const current = store.current(id)[role];
  if (!assignmentAllowed(check.user, role, userId, current?.id ?? null)) {
    authStore().audit({ user: check.user, visitId: id, action: 'care_team.assign', result: 'denied' });
    return Response.json({ error: role === 'desk' ? 'An Ayushman Mitra can take or release only their own case; an admin can assign someone else.' : 'A doctor can only take a case themselves.', reason: 'role' }, { status: 403, headers: noStore });
  }
  const account = userId ? authStore().getUser(userId) : null;
  if (userId && (!account || account.disabled || account.role !== role)) {
    return Response.json({ error: `Choose an active ${role === 'doctor' ? 'doctor' : 'Ayushman Mitra'} account.` }, { status: 422, headers: noStore });
  }
  const assignee = account ? { id: account.id, name: account.name } : null;
  if (store.assign(id, role, assignee, check.user)) {
    authStore().audit({ user: check.user, visitId: id, action: 'care_team.assign', result: 'allowed', detail: `role:${role};user:${assignee?.id ?? 'none'}` });
    // Best effort: the assignment stands even if the inbox update fails.
    try {
      if (assignee) taskStore().reassignOpenWorkflowTasks(`workflow:${id}:`, role, assignee, check.user, role === 'doctor' ? 'Treating doctor changed' : 'Ayushman Mitra changed');
      automateClaimWorkflow(snapshot, check.user);
    } catch (error) {
      console.error(`[pakka] care team task update failed for ${id}; the assignment stands:`, error instanceof Error ? error.message : 'unknown error');
    }
  }
  return Response.json(view(id, check.user), { headers: noStore });
}
