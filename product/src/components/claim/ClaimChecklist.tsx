import type { ClaimItem, ClaimItemStatus } from '@/domain/claims';

const labels: Record<ClaimItemStatus, string> = {
  missing: 'Missing', proposed: 'Needs doctor confirmation', conflict: 'Conflict',
  present_unreviewed: 'Needs review', ready: 'Ready'
};

/** The same red / amber / green checklist on the desk and doctor screens. Status comes only from evaluateClaim. */
export default function ClaimChecklist({ items, testIdPrefix }: { items: ClaimItem[]; testIdPrefix: string }) {
  return <div className="claim-list" aria-live="polite">
    {items.map(item => <div key={item.id} data-testid={`${testIdPrefix}-${item.id}`} className={`claim-item ${item.status}`}>
      <strong>{item.label}</strong><span className={`status ${item.status}`}>{labels[item.status]}</span>
      <p>{item.detail}</p>
    </div>)}
  </div>;
}
