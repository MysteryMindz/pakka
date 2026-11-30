// Typed browser client for docs/api-contract-vitals.md (B10) and docs/api-contract-summary.md (S2).
import { ApiError } from './api';

export type VitalKind = 'bp' | 'pulse' | 'temperature' | 'spo2' | 'rr' | 'weight' | 'height' | 'sugar';
export const vitalLabel: Record<VitalKind, string> = {
  bp: 'Blood pressure', pulse: 'Pulse', temperature: 'Temperature', spo2: 'SpO2', rr: 'Breathing rate', weight: 'Weight', height: 'Height', sugar: 'Blood sugar',
};
export interface Reading {
  kind: VitalKind; value: string; unit: string; unitSaid: boolean; exactText: string;
  flag: 'normal' | 'high' | 'low' | 'urgent' | null; flagText: string | null;
}
export interface Parse {
  readings: Reading[];
  problems: { exactText: string; kind: VitalKind | null; message: string }[];
  unparsed: string[];
  rangeChecked: boolean;
  urgent: boolean;
}
export interface Person { name: string; role: string; }
export interface VitalsRecord {
  id: string; recordedAt: string; recordedBy: Person; exactText: string; readings: Reading[];
  withdrawn: { at: string; by: Person; reason: string } | null;
}
export interface Vitals {
  latest: (Reading & { recordId: string; recordedAt: string; recordedBy: Person })[];
  records: VitalsRecord[];
  rangeChecked: boolean;
  urgent: boolean;
}

/** 409 readings_changed / 422 problems carry a fresh parse: show it to check again. */
export class VitalsRefused extends ApiError { constructor(status: number, message: string, public reason: string, public parse: Parse) { super(status, message); } }

async function call<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string; reason?: string; parse?: Parse };
  if (!response.ok && body.parse && body.reason) throw new VitalsRefused(response.status, body.error ?? 'Not saved', body.reason, body.parse);
  if (!response.ok) throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  return body;
}
const visit = (id: string) => `/api/visits/${encodeURIComponent(id)}`;
const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export const parseVitals = async (visitId: string, exactText: string) => call<Parse>(await post(`${visit(visitId)}/vitals/parse`, { exactText }));
export const saveVitals = async (visitId: string, exactText: string, readings: Reading[], actionId: string) =>
  call<{ record: VitalsRecord; latest: Vitals; alertId?: string | null }>(await post(`${visit(visitId)}/vitals`, {
    exactText, readings: readings.map(({ kind, value, unit }) => ({ kind, value, unit })), actionId }));
export const getVitals = async (visitId: string) => call<Vitals>(await fetch(`${visit(visitId)}/vitals`, { cache: 'no-store' }));
export const withdrawVitals = async (visitId: string, recordId: string, reason: string) =>
  call<VitalsRecord>(await post(`${visit(visitId)}/vitals/${encodeURIComponent(recordId)}/withdraw`, { reason, actionId: crypto.randomUUID() }));

export interface SummaryLine {
  text: string; source: 'registration' | 'intake' | 'vitals' | 'alert' | 'previous_visit' | string;
  exactText: string | null; flag: 'urgent' | 'attention' | null;
}
export interface VisitSummary {
  encounterId: string; compiled: string; notice: string; token: string; department: string; language: string;
  lines: SummaryLine[];
  previousVisits: { encounterId: string; day: string; department: string; problem: string; plan: string[]; planStatus: 'published' | 'not_current' | 'none' }[];
}
export const getSummary = async (visitId: string) => call<VisitSummary>(await fetch(`${visit(visitId)}/summary`, { cache: 'no-store' }));
