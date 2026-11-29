// Session helpers for pages and route handlers (docs/api-contract-auth.md A1–A9).
// Role always comes from the server-side session, never from the request body.
import { cookies } from 'next/headers';
import { AuthError, AuthStore, type AccountRole, type SessionUser, type StaffRole } from './auth-store';
import { authEnforced } from './config';

export const SESSION_COOKIE = 'pakka_session';

const globalAuth = globalThis as typeof globalThis & { pakkaAuthStore?: AuthStore };
export function authStore(): AuthStore {
  if (!globalAuth.pakkaAuthStore) globalAuth.pakkaAuthStore = new AuthStore();
  return globalAuth.pakkaAuthStore;
}

/** For server components: the signed-in staff user, or null. Redirect before rendering patient data. */
export async function getSessionUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(SESSION_COOKIE)?.value;
  const result = authStore().session(token);
  return 'user' in result ? result.user : null;
}

/**
 * For server components: the user if their role may open the page, else null (redirect to /login).
 * Pass `visitId` on a visit page: a patient may open only their own visits.
 */
export async function requireUser(roles: readonly AccountRole[], visitId?: string): Promise<SessionUser | null> {
  const user = await getSessionUser();
  if (!user || user.mustChangePassword || !roles.includes(user.role)) return null;
  if (user.role === 'patient' && (!visitId || !authStore().patientOwnsVisit(user.id, visitId))) return null;
  return user;
}

export function tokenFrom(request: Request): string | null {
  const header = request.headers.get('cookie');
  if (!header) return null;
  for (const part of header.split(';')) {
    const [name, ...rest] = part.trim().split('=');
    if (name === SESSION_COOKIE) return decodeURIComponent(rest.join('='));
  }
  return null;
}

export function clientKey(request: Request): string {
  return request.headers.get('x-forwarded-for')?.split(',')[0].trim() || request.headers.get('x-real-ip') || 'local';
}

/** Signs a patient in straight after registering on their own phone (never on a shared kiosk). */
export function signInPatient(request: Request, username: string, temporaryPassword: string): string | null {
  try {
    return sessionCookie(request, authStore().login(username, temporaryPassword, clientKey(request)).token);
  } catch {
    return null;
  }
}

function secureCookies(request: Request): boolean {
  return new URL(request.url).protocol === 'https:' || process.env.PAKKA_COOKIE_SECURE === '1';
}

export function sessionCookie(request: Request, token: string): string {
  return `${SESSION_COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=${8 * 60 * 60}${secureCookies(request) ? '; Secure' : ''}`;
}

export function clearedCookie(request: Request): string {
  return `${SESSION_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0${secureCookies(request) ? '; Secure' : ''}`;
}

const noStore = { 'Cache-Control': 'no-store' };

export function authErrorResponse(error: unknown): Response {
  if (error instanceof AuthError) {
    const headers: Record<string, string> = { ...noStore };
    if (error.retryAfterSeconds) headers['Retry-After'] = String(error.retryAfterSeconds);
    return Response.json({ error: error.message, ...(error.reason ? { reason: error.reason } : {}),
      ...(error.retryAfterSeconds ? { retryAfterSeconds: error.retryAfterSeconds } : {}) }, { status: error.status, headers });
  }
  return Response.json({ error: error instanceof Error ? error.message : 'Request failed' }, { status: 422, headers: noStore });
}

/** Same-origin check for writes (CSRF). Browsers send Origin on every same-origin fetch POST. */
export function sameOrigin(request: Request): boolean {
  const origin = request.headers.get('origin');
  if (!origin) return false;
  const url = new URL(request.url);
  const host = request.headers.get('x-forwarded-host') ?? request.headers.get('host') ?? url.host;
  const proto = request.headers.get('x-forwarded-proto') ?? url.protocol.replace(':', '');
  return origin === `${proto}://${host}` || origin === url.origin;
}

export interface GuardOptions {
  /** Including 'patient' allows a patient, but only for their own visit (`visitId` is then required). */
  roles: readonly AccountRole[];
  /** Audit action name, e.g. "care_plan.structure". */
  action: string;
  visitId?: string | null;
  write?: boolean;
  /** Only the change-password endpoint may be used while a password change is required. */
  allowPasswordChange?: boolean;
}

export type GuardResult = { user: SessionUser | null } | { response: Response };

/**
 * Checks login, role, forced password change and same origin, and writes the audit entry.
 * `{ user: null }` only when enforcement is switched off (synthetic mode transition).
 */
export function guard(request: Request, options: GuardOptions): GuardResult {
  if (!authEnforced()) return { user: null };
  const store = authStore();
  const visitId = options.visitId ?? null;
  if (options.write && !sameOrigin(request)) {
    return { response: Response.json({ error: 'Cross-site request refused.' }, { status: 403, headers: noStore }) };
  }
  const session = store.session(tokenFrom(request));
  if (!('user' in session)) {
    return { response: Response.json({ error: 'Please log in.', reason: session.reason }, { status: 401, headers: noStore }) };
  }
  const { user } = session;
  if (user.mustChangePassword && !options.allowPasswordChange) {
    return { response: Response.json({ error: 'Change your password first.', reason: 'password_change_required' }, { status: 403, headers: noStore }) };
  }
  if (!options.roles.includes(user.role)) {
    store.audit({ user, visitId, action: options.action, result: 'denied' });
    return { response: Response.json({ error: "You don't have access to this.", reason: 'role' }, { status: 403, headers: noStore }) };
  }
  if (user.role === 'patient' && (!visitId || !store.patientOwnsVisit(user.id, visitId))) {
    store.audit({ user, visitId, action: options.action, result: 'denied' });
    return { response: Response.json({ error: "You don't have access to this visit.", reason: 'visit' }, { status: 403, headers: noStore }) };
  }
  if (visitId || options.write) store.audit({ user, visitId, action: options.action, result: 'allowed' });
  return { user };
}

/**
 * Existing request bodies still carry actorRole; it must agree exactly with the session role.
 * An admin is never allowed to act as a doctor (clinical confirmation stays with doctors).
 */
const actorRoleFor: Record<string, AccountRole> = { doctor: 'doctor', mitra: 'desk', desk: 'desk', nurse: 'nurse', admin: 'admin', patient: 'patient' };

/** Staff roles plus the patient themself: who may read a visit. */
export const VISIT_READERS: readonly AccountRole[] = ['doctor', 'nurse', 'desk', 'admin', 'patient'];
export type { StaffRole };
export function actorRoleMismatch(user: SessionUser | null, bodyRole: unknown): Response | null {
  if (!user || bodyRole === undefined || bodyRole === null) return null;
  const mapped = typeof bodyRole === 'string' ? actorRoleFor[bodyRole] : undefined;
  if (mapped === user.role) return null;
  return Response.json({ error: 'The request role does not match your login.', reason: 'role' }, { status: 403, headers: noStore });
}
