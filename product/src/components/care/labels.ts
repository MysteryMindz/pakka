import type { CareKind, CarePlanView } from '@/lib/client/care-api';

export const kindLabels: Record<CareKind, string> = {
  care_medicine: 'Medicine', care_test: 'Test', care_warning: 'Warning', care_avoid: 'Avoid', care_followup: 'Follow-up',
};
export const statusText = { proposed: 'Proposed', confirmed: 'Confirmed' } as const;

export function teachResultClass(result: CarePlanView['teachback']['result']): string {
  return result === 'difference' ? 'difference' : result === 'review_required' ? 'review' : 'repeated';
}
