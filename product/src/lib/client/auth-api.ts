// Typed browser client for docs/api-contract-auth.md. Sessions are HttpOnly cookies set by the server: this file
// never reads, stores or sends tokens itself. Same-origin fetch sends the cookie and the Origin header.
import { ApiError, type LanguageCode } from './api';

export type StaffRole = 'doctor' | 'nurse' | 'desk' | 'admin';
export interface SessionUser { id: string; name: string; role: StaffRole; mustChangePassword: boolean; }
export interface StaffAccount { id: string; username: string; name: string; role: StaffRole; disabled: boolean; lastLoginAt: string | null; }
export interface AuditEvent { at: string; userId: string | null; userName: string | null; role: string; visitId: string | null; action: string; result: 'allowed' | 'denied'; }
export interface PatientLink { path: string; expiresAt: string; }
export interface ConsentText {
  version: string;
  language: LanguageCode;
  status: 'draft' | 'approved';
  title: string;
  sections: { heading: string; text: string }[];
  spokenText: string;
}
export interface WorklistVisit {
  encounterId: string; token: string; department: string; room: string; name: string; age: string; sex: string; problem: string;
  status: 'waiting' | 'called' | 'seen';
  carePlan: 'none' | 'draft' | 'published' | 'stale';
}

export const roleHome: Record<StaffRole, string> = { doctor: '/doctor', nurse: '/nurse', desk: '/nurse', admin: '/admin' };
export const roleLabel: Record<StaffRole, string> = { doctor: 'Doctor', nurse: 'Nurse', desk: 'Registration desk', admin: 'Administrator' };

/** Errors carry the server's `reason` ("expired", "missing", "password_change_required") and `retryAfterSeconds`. */
export class AuthError extends ApiError {
  constructor(status: number, message: string, public reason: string | null, public retryAfterSeconds: number | null) { super(status, message); }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => ({})) as T & { error?: string; reason?: string; retryAfterSeconds?: number };
  if (!response.ok) throw new AuthError(response.status, body.error ?? `Request failed (${response.status})`, body.reason ?? null, body.retryAfterSeconds ?? null);
  return body;
}
const send = <T,>(url: string, method: string, body?: unknown) =>
  call<T>(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });

/** Where a staff page goes when the server says "not logged in" or "change your password first". */
export function authRedirect(error: unknown): string | null {
  if (!(error instanceof ApiError)) return null;
  const here = typeof window === 'undefined' ? '/' : window.location.pathname + window.location.search;
  if (error.status === 401) return `/login?next=${encodeURIComponent(here)}`;
  if (error.status === 403 && error instanceof AuthError && error.reason === 'password_change_required') return `/account/password?next=${encodeURIComponent(here)}`;
  return null;
}

/** Only same-site paths are followed after login, so a crafted ?next= cannot send staff elsewhere. */
export function safeNext(next: string | null, fallback: string): string {
  return next && next.startsWith('/') && !next.startsWith('//') && !next.startsWith('/\\') ? next : fallback;
}

export const login = (username: string, password: string) => send<{ user: SessionUser }>('/api/auth/login', 'POST', { username, password });
export const logout = () => send<void>('/api/auth/logout', 'POST');
export const me = () => call<{ user: SessionUser }>('/api/auth/me');
export const changePassword = (currentPassword: string, newPassword: string) => send<void>('/api/auth/password', 'POST', { currentPassword, newPassword });

export const listUsers = () => call<{ users: StaffAccount[] }>('/api/admin/users');
export const createUser = (input: { username: string; name: string; role: StaffRole; initialPassword: string }) => send<StaffAccount>('/api/admin/users', 'POST', input);
export const updateUser = (userId: string, input: { role?: StaffRole; disabled?: boolean; name?: string }) =>
  send<StaffAccount>(`/api/admin/users/${encodeURIComponent(userId)}`, 'PATCH', input);
export const resetUserPassword = (userId: string, initialPassword: string) =>
  send<void>(`/api/admin/users/${encodeURIComponent(userId)}/password`, 'POST', { initialPassword });

export function listAudit(filter: { visitId?: string; userId?: string; from?: string; to?: string; cursor?: string | null }) {
  const query = new URLSearchParams();
  for (const [key, value] of Object.entries(filter)) if (value) query.set(key, value);
  return call<{ events: AuditEvent[]; next: string | null }>(`/api/admin/audit?${query}`);
}

export const patientAccess = (secret: string, mobileLast4: string) => send<{ visitId: string; language: LanguageCode }>('/api/patient-access', 'POST', { secret, mobileLast4 });
export const reissuePatientLink = (visitId: string) => send<{ patientLink: PatientLink }>(`/api/visits/${encodeURIComponent(visitId)}/patient-link`, 'POST', { actionId: crypto.randomUUID() });
export const getConsent = (lang: LanguageCode) => call<ConsentText>(`/api/consent?lang=${encodeURIComponent(lang)}`);
export const doctorVisits = (day?: string) => call<{ visits: WorklistVisit[] }>(`/api/doctor/visits${day ? `?day=${encodeURIComponent(day)}` : ''}`);
