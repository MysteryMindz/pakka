// Browser client for docs/api-contract-claim-case.md. The portal itself is never called.
export type CaseStepKind = 'admitted' | 'preauth_requested' | 'preauth_query' | 'preauth_query_answered'
  | 'preauth_approved' | 'preauth_rejected' | 'discharged' | 'claim_submitted';

export interface CaseEvent {
  id: string;
  kind: CaseStepKind;
  label: string;
  at: string;
  reference: string | null;
  note: string | null;
  recordedBy: { name: string; role: string };
  recordedAt: string;
  withdrawn: { at: string; by: { name: string; role: string }; reason: string } | null;
}

export interface ClaimCase {
  encounterId: string;
  status: string;
  events: CaseEvent[];
  next: { kind: CaseStepKind; label: string }[];
  countdown: null | {
    state: 'running' | 'past_target' | 'submitted';
    deadline: string;
    remainingHours: number | null;
    overdue: boolean;
    targetDays: number;
    source: string;
    illustrative: true;
    text: string;
  };
  rule: { id: string; version: string; claimTargetDays: number; claimTargetSource: string; illustrative: true };
}

export class ClaimCaseError extends Error {
  constructor(public status: number, message: string) { super(message); this.name = 'ClaimCaseError'; }
}

async function read<T>(responsePromise: Promise<Response>): Promise<T> {
  const response = await responsePromise;
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new ClaimCaseError(response.status, body.error ?? `Request failed (${response.status}).`);
  return body;
}

const base = (id: string) => `/api/visits/${encodeURIComponent(id)}/claim-case`;
const post = <T,>(url: string, body: unknown) => read<T>(fetch(url, {
  method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body),
}));

export const getClaimCase = (id: string) => read<ClaimCase>(fetch(base(id), { cache: 'no-store' }));
export const recordCaseStep = (id: string, input: { kind: CaseStepKind; at: string; reference: string | null; note: string | null }) =>
  post<{ event: CaseEvent; case: ClaimCase }>(`${base(id)}/events`, { ...input, actionId: crypto.randomUUID() });
export const withdrawCaseStep = (id: string, eventId: string, reason: string) =>
  post<{ event: CaseEvent; case: ClaimCase }>(`${base(id)}/events/${encodeURIComponent(eventId)}/withdraw`, { reason });
