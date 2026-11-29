// Admin-only account and audit endpoints (docs/api-contract-auth.md A5, A8).
import { authErrorResponse, authStore, guard } from './auth';
import { staffRoles, type StaffRole, type StaffUser } from './auth-store';

const noStore = { 'Cache-Control': 'no-store' };

function publicUser(user: StaffUser) {
  return { id: user.id, username: user.username, name: user.name, role: user.role, disabled: user.disabled,
    mustChangePassword: user.mustChangePassword, lastLoginAt: user.lastLoginAt };
}

async function jsonBody(request: Request): Promise<Record<string, unknown>> {
  const text = await request.text();
  if (text.length > 2000) throw new Error('Request is too large');
  const body: unknown = JSON.parse(text);
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid request');
  return body as Record<string, unknown>;
}

const isRole = (value: unknown): value is StaffRole => typeof value === 'string' && (staffRoles as readonly string[]).includes(value);

export function listUsersResponse(request: Request): Response {
  const check = guard(request, { roles: ['admin'], action: 'admin.users.list' });
  if ('response' in check) return check.response;
  return Response.json({ users: authStore().listUsers().map(publicUser) }, { headers: noStore });
}

export async function createUserResponse(request: Request): Promise<Response> {
  const check = guard(request, { roles: ['admin'], action: 'admin.users.create', write: true });
  if ('response' in check) return check.response;
  try {
    const body = await jsonBody(request);
    if (typeof body.username !== 'string' || typeof body.name !== 'string' || !isRole(body.role) || typeof body.initialPassword !== 'string') {
      return Response.json({ error: 'username, name, role and initialPassword are required.' }, { status: 422, headers: noStore });
    }
    const user = authStore().createUser({ username: body.username, name: body.name, role: body.role, password: body.initialPassword, mustChangePassword: true });
    return Response.json({ user: publicUser(user) }, { status: 201, headers: noStore });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function updateUserResponse(request: Request, userId: string): Promise<Response> {
  const check = guard(request, { roles: ['admin'], action: 'admin.users.update', write: true });
  if ('response' in check) return check.response;
  try {
    const body = await jsonBody(request);
    if (body.role !== undefined && !isRole(body.role)) return Response.json({ error: 'Unknown role.' }, { status: 422, headers: noStore });
    if (body.disabled !== undefined && typeof body.disabled !== 'boolean') return Response.json({ error: 'disabled must be true or false.' }, { status: 422, headers: noStore });
    if (body.name !== undefined && typeof body.name !== 'string') return Response.json({ error: 'name must be text.' }, { status: 422, headers: noStore });
    const user = authStore().updateUser(userId, { role: body.role as StaffRole | undefined, disabled: body.disabled as boolean | undefined, name: body.name as string | undefined });
    return Response.json({ user: publicUser(user) }, { headers: noStore });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export async function resetPasswordResponse(request: Request, userId: string): Promise<Response> {
  const check = guard(request, { roles: ['admin'], action: 'admin.users.reset_password', write: true });
  if ('response' in check) return check.response;
  try {
    const body = await jsonBody(request);
    if (typeof body.initialPassword !== 'string') return Response.json({ error: 'initialPassword is required.' }, { status: 422, headers: noStore });
    authStore().resetPassword(userId, body.initialPassword);
    return new Response(null, { status: 204, headers: noStore });
  } catch (error) {
    return authErrorResponse(error);
  }
}

export function auditResponse(request: Request): Response {
  const check = guard(request, { roles: ['admin'], action: 'admin.audit.read' });
  if ('response' in check) return check.response;
  const params = new URL(request.url).searchParams;
  const text = (name: string) => params.get(name)?.slice(0, 100) || undefined;
  const cursor = Number(params.get('cursor'));
  return Response.json(authStore().queryAudit({ visitId: text('visitId'), userId: text('userId'), from: text('from'), to: text('to'),
    cursor: Number.isSafeInteger(cursor) && cursor > 0 ? cursor : undefined }), { headers: noStore });
}
