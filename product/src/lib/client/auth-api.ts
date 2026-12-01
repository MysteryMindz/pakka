// Typed browser client for docs/api-contract-auth.md. Sessions are HttpOnly cookies set by the server: this file
// never reads, stores or sends tokens itself. Same-origin fetch sends the cookie and the Origin header.
import { ApiError, type LanguageCode } from './api';

export type StaffRole = 'doctor' | 'nurse' | 'desk' | 'admin';
export type Role = StaffRole | 'patient';
export interface SessionUser {
  id: string;
  username?: string;
  name: string;
  role: Role;
  mustChangePassword: boolean;
  /** Patients only: their visits, newest first. */
  visits?: { encounterId: string; token: string; day: string }[];
}
export interface StaffAccount { id: string; username: string; name: string; role: StaffRole; disabled: boolean; lastLoginAt: string | null; }
export interface AuditEvent { at: string; userId: string | null; userName: string | null; role: string; visitId: string | null; action: string; result: 'allowed' | 'denied'; detail?: string | null; }
export interface ConsentText {
  version: string;
  language: LanguageCode;
  status: 'draft' | 'approved';
  approvedBy?: string | null;
  title: string;
  sections: { heading: string; text: string }[];
  /** Button and decline text in the consent's own language. */
  acceptLabel?: string;
  declineLabel?: string;
  declinedText?: string;
  spokenText: string;
}
export interface WorklistVisit {
  encounterId: string; token: string; department: string; room: string; name: string; age: string; sex: string; problem: string;
  status: 'waiting' | 'called' | 'seen';
  carePlan: 'none' | 'draft' | 'published' | 'stale';
  vitals?: { recordedAt: string; flag: 'urgent' | 'outside_range' | 'normal' | 'not_checked' } | null;
  intake?: { assistedBy: { name: string; role: string } | null; answeredBy: 'patient' | 'representative'; representative?: { name: string; relation: string } | null } | null;
  /** Set when the name or problem is not in English; `english` is an automatic translation, when one was possible. */
  language?: LanguageCode | null;
  english?: { name: string | null; problem: string | null; method?: 'ai' | 'rules'; complete?: boolean };
}

const staffHome: Record<StaffRole, string> = { doctor: '/doctor', nurse: '/nurse', desk: '/nurse', admin: '/admin' };
/** Where each person lands after signing in. A patient goes to their newest visit. */
export function homeFor(user: SessionUser): string {
  if (user.role === 'patient') return user.visits?.[0] ? `/patient/${encodeURIComponent(user.visits[0].encounterId)}` : '/patient';
  return staffHome[user.role];
}
export const roleLabel: Record<Role, string> = { doctor: 'Doctor', nurse: 'Nurse', desk: 'Registration desk', admin: 'Administrator', patient: 'Patient' };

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

export interface PatientAccount { username: string; temporaryPassword: string | null; isNew: boolean; }
/** Desk: a new temporary password for a patient who forgot theirs (shown once; their sessions end). */
export const resetPatientPassword = (username: string) => send<PatientAccount>(`/api/patients/${encodeURIComponent(username)}/password`, 'POST', { actionId: crypto.randomUUID() });
/** Desk: attach this visit to a returning patient's existing account. */
export const linkPatientAccount = (visitId: string, username: string) => send<PatientAccount>(`/api/visits/${encodeURIComponent(visitId)}/patient-account`, 'POST', { username, actionId: crypto.randomUUID() });
export const getConsent = (lang: LanguageCode) => call<ConsentText>(`/api/consent?lang=${encodeURIComponent(lang)}`);
/** Without `day`, the server's hospital "today" (India time); the response says which day it is. */
export const doctorVisits = (day?: string) => call<{ day: string; visits: WorklistVisit[] }>(`/api/doctor/visits${day ? `?day=${encodeURIComponent(day)}` : ''}`);

/** Admin: permanently erase a visit and everything about it (auth contract A10). Only an audit tombstone remains. */
export const eraseVisit = (visitId: string, reason: string) =>
  send<{ visitId: string; erased: true; removedPatientAccount: boolean }>(`/api/admin/visits/${encodeURIComponent(visitId)}`, 'DELETE', { reason });
