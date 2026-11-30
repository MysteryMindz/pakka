// Typed browser client for the Phase 1 endpoints in docs/api-contract.md.

export type LanguageCode = string;
export const fieldKeys = ['name', 'age', 'sex', 'mobile', 'location', 'problem', 'duration'] as const;
export type FieldKey = typeof fieldKeys[number];

export interface AppConfig {
  demoMode: boolean;
  /** `synthetic` (default): fictional data only, notice shown. `real`: protections verified at server start. */
  dataMode?: 'synthetic' | 'real';
  /** Always true: logins are enforced. Kept by the server for compatibility. */
  authEnforced?: boolean;
  providers: { ai: 'claude' | 'groq' | 'sarvam' | 'rules'; stt: 'sarvam' | 'browser'; tts: 'sarvam' | 'browser' };
}

export interface LanguageInfo {
  code: LanguageCode;
  bcp47: string;
  name: string;
  nativeName: string;
  script: string;
  status: 'reviewed' | 'draft';
  reviewedBy: string | null;
  speech: { serverStt: boolean; serverTts: boolean };
}
export interface LanguagesResponse { default: LanguageCode; languages: LanguageInfo[]; }

export interface I18nPack { code: LanguageCode; status: 'reviewed' | 'draft'; ui: Record<string, string>; }

export type SttResult =
  | { kind: 'text'; text: string; language: LanguageCode | null }
  | { kind: 'fallback' } // 501 or 502: use browser recognition or typing
  | { kind: 'rejected'; message: string }; // 422: bad audio

/** `display` is in the session language (shown to the patient); `value` is the canonical form for staff screens. */
export interface FilledField { value: string; display: string; exactText: string; language: LanguageCode; }

export interface TurnRequest {
  sessionId?: string | null;
  language: LanguageCode;
  exactText: string;
  field?: FieldKey | null;
  sttLanguage?: LanguageCode | null;
  actionId: string;
  /** Required on the opening turn (auth contract A7): no consent, no session. */
  consent?: { version: string; language: LanguageCode; accepted: true };
  /** Assisted intake (I1): who answered. Only on the opening turn; omitted = the patient answered. */
  assistance?: { answeredBy: 'patient' } | { answeredBy: 'representative'; representative: { name: string; relation: string } };
}

export interface TurnResponse {
  sessionId: string;
  language: LanguageCode;
  switched: boolean;
  fields: Partial<Record<FieldKey, FilledField>>;
  filledThisTurn: FieldKey[];
  nextQuestion: { field: FieldKey; text: string } | null;
  error: string | null;
  warning: { message: string; alertId: string | null } | null;
  readback: { text: string; spokenText: string } | null;
  extractor: 'claude' | 'groq' | 'sarvam' | 'rules';
}

/** `syntheticAcknowledged` is sent only in synthetic data mode. */
/** `signIn: true` only on the patient's own phone: the server also signs them in. Never on a shared kiosk. */
export interface RegisterRequest { sessionId: string; actionId: string; syntheticAcknowledged?: true; signIn?: true; }
export interface RegistrationReceipt {
  encounterId: string;
  token: string;
  department: string;
  room: string;
  reviewNeeded: boolean;
  day: string;
  language?: LanguageCode;
  /** The patient's sign-in (auth contract A6). The temporary password is returned once; null for returning patients. */
  patientAccount?: { username: string; temporaryPassword: string | null; isNew: boolean };
  /** True when the server signed the patient in on this device (own phone); false on a staff or kiosk device. */
  signedIn?: boolean;
  intake?: { assistedBy: { name: string; role: string } | null; answeredBy: 'patient' | 'representative'; representative?: { name: string; relation: string } | null } | null;
}

export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'ApiError'; }
}

async function json<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  return body;
}

function post(url: string, body: unknown): Promise<Response> {
  return fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
}

export async function getConfig(): Promise<AppConfig> {
  return json<AppConfig>(await fetch('/api/config', { cache: 'no-store' }));
}

export async function getLanguages(): Promise<LanguagesResponse> {
  return json<LanguagesResponse>(await fetch('/api/languages', { cache: 'no-store' }));
}

export async function getI18n(code: LanguageCode): Promise<I18nPack> {
  return json<I18nPack>(await fetch(`/api/i18n/${encodeURIComponent(code)}`, { cache: 'no-store' }));
}

export async function postStt(audio: Blob, languageHint: LanguageCode | 'auto'): Promise<SttResult> {
  const form = new FormData();
  const extension = audio.type.includes('ogg') ? 'ogg' : audio.type.includes('mp4') ? 'mp4' : audio.type.includes('wav') ? 'wav' : 'webm';
  form.append('audio', audio, `speech.${extension}`);
  form.append('languageHint', languageHint);
  let response: Response;
  try { response = await fetch('/api/stt', { method: 'POST', body: form }); }
  catch { return { kind: 'fallback' }; }
  if (response.status === 501 || response.status === 502 || response.status === 404) return { kind: 'fallback' };
  if (response.status === 422) {
    const body = await response.json().catch(() => ({})) as { error?: string };
    return { kind: 'rejected', message: body.error ?? 'The recording could not be used.' };
  }
  const body = await json<{ text: string; language: LanguageCode | null }>(response);
  return { kind: 'text', text: body.text, language: body.language };
}

/** Server speech audio, or null when the browser should speak instead (204, 502, or any failure). */
export async function fetchTts(text: string, lang: LanguageCode): Promise<Blob | null> {
  try {
    const response = await fetch(`/api/tts?lang=${encodeURIComponent(lang)}&text=${encodeURIComponent(text.slice(0, 500))}`);
    if (response.status !== 200) return null;
    const blob = await response.blob();
    return blob.size > 0 ? blob : null;
  } catch { return null; }
}

export async function registrationTurn(request: TurnRequest): Promise<TurnResponse> {
  return json<TurnResponse>(await post('/api/registration/turn', request));
}

export async function register(request: RegisterRequest): Promise<RegistrationReceipt> {
  return json<RegistrationReceipt>(await post('/api/registration', request));
}

/** Fills `{name}` placeholders in pack text. */
export function fill(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (match, key: string) => (key in values ? String(values[key]) : match));
}
