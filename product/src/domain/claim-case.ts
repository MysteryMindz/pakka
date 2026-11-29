// Ayushman desk case tracker (B12, docs/api-contract-claim-case.md): the steps a Mitra sees on the government portal,
// entered by hand (Pakka is not connected to the portal), in a checked order, with the claim-preparation reminder.
// Pakka never decides an outcome: "approved" or "rejected" only ever repeats what staff read on the portal.

export const caseEventKinds = [
  'admitted', 'preauth_requested', 'preauth_query', 'preauth_query_answered', 'preauth_approved', 'preauth_rejected', 'discharged', 'claim_submitted',
] as const;
export type CaseEventKind = typeof caseEventKinds[number];

export interface CaseEvent {
  id: string;
  kind: CaseEventKind;
  at: string;
  reference: string | null;
  note: string | null;
  recordedBy: { name: string; role: string };
  recordedAt: string;
  withdrawn: { at: string; by: { name: string; role: string }; reason: string } | null;
}

export interface ClaimTimingRule {
  id: string;
  version: string;
  claimTargetDays: number;
  claimTargetSource: string;
}

export type CaseStatus = 'not_started' | 'admitted' | 'preauth_pending' | 'preauth_query' | 'preauth_approved' | 'preauth_rejected' | 'discharged' | 'claim_submitted';

/** What each step needs before it, and what it needs to carry. */
const NEEDS: Record<CaseEventKind, { after: CaseEventKind[]; reference: boolean; note: boolean; label: string }> = {
  admitted: { after: [], reference: false, note: false, label: 'Admitted' },
  preauth_requested: { after: ['admitted'], reference: true, note: false, label: 'Pre-authorisation requested on the portal' },
  preauth_query: { after: ['preauth_requested'], reference: false, note: true, label: 'Portal raised a query on the pre-authorisation' },
  preauth_query_answered: { after: ['preauth_query'], reference: false, note: true, label: 'Query answered on the portal' },
  preauth_approved: { after: ['preauth_requested'], reference: true, note: false, label: 'Portal shows pre-authorisation approved' },
  preauth_rejected: { after: ['preauth_requested'], reference: false, note: true, label: 'Portal shows pre-authorisation rejected' },
  discharged: { after: ['admitted'], reference: false, note: false, label: 'Discharged' },
  claim_submitted: { after: ['discharged', 'preauth_approved'], reference: true, note: false, label: 'Claim submitted on the portal' },
};
const ONCE: CaseEventKind[] = ['admitted', 'preauth_requested', 'preauth_approved', 'preauth_rejected', 'discharged', 'claim_submitted'];

export const eventLabel = (kind: CaseEventKind) => NEEDS[kind].label;

const standing = (events: CaseEvent[]) => events.filter(event => !event.withdrawn).sort((a, b) => a.at.localeCompare(b.at) || a.recordedAt.localeCompare(b.recordedAt));
const latest = (events: CaseEvent[], kind: CaseEventKind) => standing(events).filter(event => event.kind === kind).at(-1) ?? null;

export class CaseEventRefused extends Error {
  constructor(message: string) { super(message); this.name = 'CaseEventRefused'; }
}

/** Throws unless `kind` may be recorded now, at `at`, with these fields. */
export function checkEvent(events: CaseEvent[], input: { kind: CaseEventKind; at: string; reference: string | null; note: string | null }, now = new Date()): void {
  const need = NEEDS[input.kind];
  const at = Date.parse(input.at);
  if (!/^\d{4}-\d{2}-\d{2}T/.test(input.at) || Number.isNaN(at)) throw new CaseEventRefused('at must be a date and time (ISO 8601).');
  if (at > now.getTime() + 5 * 60 * 1000) throw new CaseEventRefused('A step cannot be in the future.');
  if (need.reference && !input.reference) throw new CaseEventRefused(`${need.label}: enter the portal reference number.`);
  if (need.note && !input.note) throw new CaseEventRefused(`${need.label}: enter what the portal says, in a short note.`);
  if (ONCE.includes(input.kind) && latest(events, input.kind)) throw new CaseEventRefused(`${need.label} is already recorded; withdraw it first to correct it.`);
  for (const before of need.after) {
    const prior = latest(events, before);
    if (!prior) throw new CaseEventRefused(`${need.label} needs "${NEEDS[before].label}" first.`);
    if (Date.parse(prior.at) > at) throw new CaseEventRefused(`${need.label} cannot be before "${NEEDS[before].label}" (${prior.at}).`);
  }
  if (input.kind === 'preauth_approved' && latest(events, 'preauth_rejected')) throw new CaseEventRefused('The portal already shows this pre-authorisation rejected.');
  if (input.kind === 'preauth_rejected' && latest(events, 'preauth_approved')) throw new CaseEventRefused('The portal already shows this pre-authorisation approved.');
  if (input.kind === 'preauth_query' && (latest(events, 'preauth_approved') || latest(events, 'preauth_rejected'))) {
    throw new CaseEventRefused('The pre-authorisation is already decided on the portal; there is no open query stage.');
  }
  if (input.kind === 'preauth_query_answered') {
    const query = latest(events, 'preauth_query')!;
    const answered = latest(events, 'preauth_query_answered');
    if (answered && answered.at >= query.at) throw new CaseEventRefused('The latest query is already answered.');
  }
}

export function caseStatus(events: CaseEvent[]): CaseStatus {
  const has = (kind: CaseEventKind) => Boolean(latest(events, kind));
  if (has('claim_submitted')) return 'claim_submitted';
  if (has('discharged')) return 'discharged';
  if (has('preauth_rejected')) return 'preauth_rejected';
  if (has('preauth_approved')) return 'preauth_approved';
  const query = latest(events, 'preauth_query');
  const answered = latest(events, 'preauth_query_answered');
  if (query && (!answered || answered.at < query.at)) return 'preauth_query';
  if (has('preauth_requested')) return 'preauth_pending';
  return has('admitted') ? 'admitted' : 'not_started';
}

/** The steps that could be recorded next (each still checked by checkEvent when entered). */
export function nextSteps(events: CaseEvent[], now = new Date()): CaseEventKind[] {
  return caseEventKinds.filter(kind => {
    try {
      checkEvent(events, { kind, at: now.toISOString(), reference: 'x', note: 'x' }, now);
      return true;
    } catch {
      return false;
    }
  });
}

/**
 * The claim-preparation reminder: `claimTargetDays` from discharge. A reminder only: running late never blocks a
 * step and never says a claim is rejected.
 */
export function claimCountdown(events: CaseEvent[], rule: ClaimTimingRule, now = new Date()) {
  const discharge = latest(events, 'discharged');
  if (!discharge) return null;
  const submitted = latest(events, 'claim_submitted');
  const deadline = new Date(Date.parse(discharge.at) + rule.claimTargetDays * 24 * 60 * 60 * 1000);
  const base = { deadline: deadline.toISOString(), targetDays: rule.claimTargetDays, source: rule.claimTargetSource, illustrative: true };
  if (submitted) return { ...base, state: 'submitted' as const, text: `Claim submitted ${submitted.at.slice(0, 10)}.`, overdue: false, remainingHours: null };
  const remaining = deadline.getTime() - now.getTime();
  if (remaining <= 0) {
    return { ...base, state: 'past_target' as const, overdue: true, remainingHours: 0,
      text: `Past the ${rule.claimTargetDays}-day target: check the applicable rules. This is a reminder, not a rejection.` };
  }
  const hours = Math.floor(remaining / 3_600_000);
  return { ...base, state: 'running' as const, overdue: false, remainingHours: hours,
    text: `${Math.floor(hours / 24)} days ${hours % 24} hours left of the ${rule.claimTargetDays}-day target for preparing the claim.` };
}
