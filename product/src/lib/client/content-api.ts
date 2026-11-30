// Typed browser client for docs/api-contract-content.md (hospital content, B13).
import { ApiError, type LanguageCode } from './api';

export type ContentKind = 'hospital' | 'rooms' | 'departments' | 'answers' | 'schemes';
export const contentKinds: ContentKind[] = ['hospital', 'rooms', 'departments', 'answers', 'schemes'];
export const kindTitle: Record<ContentKind, string> = { hospital: 'Hospital details', rooms: 'Rooms and directions', departments: 'Departments', answers: 'Ask answers', schemes: 'Schemes (help with costs)' };

export interface TextEntry { text: string; status: 'draft' | 'reviewed'; reviewedBy: string | null; }
/** One entry per offered language; null = not written yet. English is required. */
export type LocalText = Record<LanguageCode, TextEntry | null>;

export interface HospitalData {
  name: LocalText; address: LocalText; helpDesk: LocalText; emergencyEntrance: LocalText; openingHours: LocalText; phone?: string | null;
}
/** Services a room holds, used by the hospital guide; each service is on at most one room. */
export type RoomService = 'lab' | 'xray' | 'scan' | 'ecg' | 'pharmacy';
export const roomServices: { value: RoomService; label: string }[] = [
  { value: 'lab', label: 'Lab tests' }, { value: 'xray', label: 'X-ray' }, { value: 'scan', label: 'Scan (ultrasound, CT, MRI)' },
  { value: 'ecg', label: 'ECG' }, { value: 'pharmacy', label: 'Pharmacy' },
];
export interface RoomData { id: string; name: LocalText; floor: string; directions: LocalText; services?: RoomService[]; }
export interface DepartmentData {
  code: string; name: LocalText; roomId: string; avgMinutesPerPatient: number; doctorsOnDuty: number;
  keywords: Record<LanguageCode, string[]>; ageRule: { maxAge?: number; minAge?: number } | null; fallback: boolean;
}
export interface AnswerData { id: string; questions: Record<LanguageCode, string[]>; answer: LocalText; roomId?: string | null; }
/** A scheme the hospital helps patients with (scheme contract S1). Facts come with an official source and a last-checked date. */
export interface SchemeData {
  id: string; name: LocalText; summary: LocalText; documents: LocalText;
  appliesTo: ('opd' | 'admission')[];
  match: { anyOf: { question: 'ayushmanCard' | 'rationCard' | 'age70'; is: 'yes' | 'no' }[] };
  states: string[];
  source: { title: string; url: string }; lastCheckedOn: string;
}
export interface ContentData { hospital: HospitalData; rooms: RoomData[]; departments: DepartmentData[]; answers: AnswerData[]; schemes: SchemeData[]; }

export interface Person { id: string; name: string; }
export interface Issue { path: string; message: string; }
export interface DraftVersion<K extends ContentKind = ContentKind> {
  version: number; data: ContentData[K]; createdBy: Person; createdAt: string; updatedBy: Person; updatedAt: string;
  validation: { errors: Issue[]; warnings: Issue[] };
}
export interface PublishedVersion<K extends ContentKind = ContentKind> {
  version: number; fictional: boolean; data: ContentData[K]; publishedAt: string; publishedBy: Person; approvedBy?: Person | null; note?: string | null;
}
export interface KindState<K extends ContentKind = ContentKind> {
  kind: K;
  published: PublishedVersion<K> | null;
  draft: DraftVersion<K> | null;
  history: Omit<PublishedVersion<K>, 'data'>[];
}
export interface ContentOverview {
  fictionalBlocker: boolean;
  kinds: { kind: ContentKind; published: { version: number; fictional: boolean; publishedAt: string; publishedBy: Person } | null;
    draft: { version: number; updatedAt: string; updatedBy: Person; errors: number; warnings: number } | null }[];
}

/** Errors carry the server's `reason` (draft_exists, draft_changed, invalid, missing_reference, second_admin_required). */
export class ContentError extends ApiError {
  constructor(status: number, message: string, public reason: string | null, public body: Record<string, unknown>) { super(status, message); }
}

async function call<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, { cache: 'no-store', ...init });
  if (response.status === 204) return undefined as T;
  const body = await response.json().catch(() => ({})) as T & { error?: string; reason?: string };
  if (!response.ok) throw new ContentError(response.status, body.error ?? `Request failed (${response.status})`, body.reason ?? null, body as Record<string, unknown>);
  return body;
}
const send = <T,>(url: string, method: string, body?: unknown) =>
  call<T>(url, { method, headers: { 'content-type': 'application/json' }, body: body === undefined ? undefined : JSON.stringify(body) });
const base = (kind: ContentKind) => `/api/admin/content/${kind}`;

export const contentOverview = () => call<ContentOverview>('/api/admin/content');
export const getKind = <K extends ContentKind>(kind: K) => call<KindState<K>>(base(kind));
export const startDraft = <K extends ContentKind>(kind: K, from: 'published' | 'empty') => send<DraftVersion<K>>(`${base(kind)}/draft`, 'POST', { from });
export const saveDraft = <K extends ContentKind>(kind: K, data: ContentData[K], expectedUpdatedAt: string) =>
  send<DraftVersion<K>>(`${base(kind)}/draft`, 'PUT', { data, expectedUpdatedAt });
export const discardDraft = (kind: ContentKind) => send<void>(`${base(kind)}/draft`, 'DELETE');
export const publishDraft = <K extends ContentKind>(kind: K, expectedUpdatedAt: string, note: string) =>
  send<PublishedVersion<K>>(`${base(kind)}/draft/publish`, 'POST', { expectedUpdatedAt, note });

/** A blank translatable text with every offered language present. */
export function emptyText(languages: LanguageCode[]): LocalText {
  return Object.fromEntries(languages.map(code => [code, null])) as LocalText;
}

/** Sets one language's text. Changing the text resets that language to draft, so an edit never keeps an old review. */
export function withText(value: LocalText, language: LanguageCode, text: string): LocalText {
  const previous = value[language];
  if (!text.trim() && language !== 'en') return { ...value, [language]: null };
  const changed = !previous || previous.text !== text;
  return { ...value, [language]: { text, status: changed ? 'draft' : previous.status, reviewedBy: changed ? null : previous.reviewedBy } };
}

/** Public text resolved for one language (contract C6): `draft` when it is an unreviewed translation. */
export interface ShownText { text: string; language: LanguageCode; draft: boolean; }
export type AskResult =
  | { kind: 'answered'; answer: ShownText; answerId: string; version: number; fictional?: boolean;
      directions: { roomId: string; name: ShownText; floor: string; directions: ShownText } | null }
  | { kind: 'unknown'; answer: ShownText; fictional?: boolean };

/** Kiosk Ask (public): answers only from the hospital's published content. */
export async function askHospital(exactText: string, language: LanguageCode): Promise<AskResult> {
  const response = await fetch('/api/hospital/ask', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ exactText, language }) });
  const body = await response.json().catch(() => ({})) as AskResult & { error?: string };
  if (!response.ok) throw new ApiError(response.status, body.error ?? 'Could not get an answer.');
  return body;
}
