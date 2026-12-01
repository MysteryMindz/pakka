'use client';

// Patient forms (docs/api-contract-forms.md): read a form, send one answer for proposals, save confirmed answers.
import type { FieldProposal } from '@/domain/form-extract';
import type { FormAnswer, FormRecord, FormStatus } from '@/domain/forms';
import type { LanguageCode } from '@/domain/languages';
import { ApiError } from './api';

export interface FormView {
  formId: string;
  formVersion: number;
  status: FormStatus;
  record: FormRecord | null;
  prefill: Record<string, FormAnswer>;
  history: { revision: number; at: string; by: { name: string; role: string } }[];
}

export interface TurnResult {
  proposals?: FieldProposal[];
  consent?: 'agreed' | 'declined' | 'unsure';
  warning: { message: string; alertId: string | null } | null;
  /** The patient asked about the question: an explanation to show and read out. Nothing was filled. */
  help?: { text: string; language: LanguageCode; draft: boolean; fieldId: string | null };
  extractor: 'claude' | 'groq' | 'sarvam' | 'rules';
}

const base = (visitId: string, formId: string) => `/api/visits/${encodeURIComponent(visitId)}/forms/${encodeURIComponent(formId)}`;

async function json<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  return body;
}

const post = (url: string, body: unknown) =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

export async function getForm(visitId: string, formId: string): Promise<FormView> {
  return json<FormView>(await fetch(base(visitId, formId), { cache: 'no-store' }));
}

export async function formTurn(visitId: string, formId: string, body: {
  sectionId?: string; fieldId?: string | null; candidate?: string | null; consent?: true; language: LanguageCode; exactText: string; actionId: string;
}): Promise<TurnResult> {
  return json<TurnResult>(await post(`${base(visitId, formId)}/turn`, body));
}

export async function formAction(visitId: string, formId: string, body: Record<string, unknown> & { action: string; expectedRevision: number }): Promise<FormView> {
  return json<FormView>(await post(base(visitId, formId), body));
}
