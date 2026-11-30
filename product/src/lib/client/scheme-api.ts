// Typed browser client for docs/api-contract-schemes.md (B8 scheme help). Pakka never decides eligibility:
// results only say "might apply" / "ask the desk"; the desk records what the official portal says.
import { ApiError, type LanguageCode } from './api';

export interface Shown { text: string; language: LanguageCode; draft: boolean; }
export type YesNo = 'yes' | 'no' | 'not_sure';
export interface SchemeAnswers { ayushmanCard?: YesNo; rationCard?: YesNo; state?: string; visitType?: 'opd' | 'admission'; age70?: 'yes' | 'no' | null; }
export interface SchemeResult {
  schemeId: string; name: Shown; summary?: Shown; documents?: Shown; why: Shown;
  source?: { title: string; url: string }; lastCheckedOn?: string;
}
export type DeskOutcome = 'found_on_portal' | 'not_found_on_portal' | 'documents_needed' | 'not_checked';
export interface DeskCheck { status: 'pending' | 'checked'; checkedAt: string | null; checkedBy: string | null; outcome: DeskOutcome | null; note: string | null; }
export interface SchemeHelp {
  status: 'not_started' | 'answered';
  questions: { key: 'ayushmanCard' | 'rationCard' | 'state'; text: Shown; answers: string[] }[];
  answers: SchemeAnswers;
  /** From the registered place ("Ganjam, Odisha" → OD), or null: pre-fills the state question. */
  suggestedState?: string | null;
  answeredAt?: string | null;
  language?: LanguageCode;
  mightApply: SchemeResult[];
  askDesk: SchemeResult[];
  notForThisVisit: SchemeResult[];
  fictional: boolean;
  desk: DeskCheck;
}
export interface DeskItem { encounterId: string; token: string; name: string; answeredAt: string; mightApply: string[]; askDesk: string[]; desk: DeskCheck; }

export const deskOutcomeText: Record<DeskOutcome, string> = {
  found_on_portal: 'Found on the official portal', not_found_on_portal: 'Not found on the official portal',
  documents_needed: 'More documents needed', not_checked: 'Not checked yet',
};

/** States and union territories, with Pakka's own codes (scheme contract S8), for the "home state" question. */
export const indianStates: [string, string][] = [
  ['AN', 'Andaman and Nicobar Islands'], ['AP', 'Andhra Pradesh'], ['AR', 'Arunachal Pradesh'], ['AS', 'Assam'], ['BR', 'Bihar'],
  ['CH', 'Chandigarh'], ['CT', 'Chhattisgarh'], ['DH', 'Dadra and Nagar Haveli and Daman and Diu'], ['DL', 'Delhi'], ['GA', 'Goa'],
  ['GJ', 'Gujarat'], ['HR', 'Haryana'], ['HP', 'Himachal Pradesh'], ['JK', 'Jammu and Kashmir'], ['JH', 'Jharkhand'], ['KA', 'Karnataka'],
  ['KL', 'Kerala'], ['LA', 'Ladakh'], ['LD', 'Lakshadweep'], ['MP', 'Madhya Pradesh'], ['MH', 'Maharashtra'], ['MN', 'Manipur'],
  ['ML', 'Meghalaya'], ['MZ', 'Mizoram'], ['NL', 'Nagaland'], ['OD', 'Odisha'], ['PY', 'Puducherry'], ['PB', 'Punjab'], ['RJ', 'Rajasthan'],
  ['SK', 'Sikkim'], ['TN', 'Tamil Nadu'], ['TG', 'Telangana'], ['TR', 'Tripura'], ['UP', 'Uttar Pradesh'], ['UK', 'Uttarakhand'], ['WB', 'West Bengal'],
];

async function call<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  return body;
}
const visit = (id: string) => `/api/visits/${encodeURIComponent(id)}`;
const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const getSchemeHelp = async (visitId: string, lang: LanguageCode) => call<SchemeHelp>(await fetch(`${visit(visitId)}/scheme-help?lang=${encodeURIComponent(lang)}`, { cache: 'no-store' }));
export const saveSchemeAnswers = async (visitId: string, answers: Pick<SchemeAnswers, 'ayushmanCard' | 'rationCard' | 'state'>, language?: LanguageCode) =>
  call<SchemeHelp>(await post(`${visit(visitId)}/scheme-help/answers`, { answers, language, actionId: crypto.randomUUID() }));
export const deskCheck = async (visitId: string, outcome: DeskOutcome, note: string) =>
  call<SchemeHelp>(await post(`${visit(visitId)}/scheme-help/desk-check`, { outcome, note, actionId: crypto.randomUUID() }));
export const deskSchemeList = async (status: 'pending' | 'checked') => call<{ day: string; items: DeskItem[] }>(await fetch(`/api/scheme-help?status=${status}`, { cache: 'no-store' }));
