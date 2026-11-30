import type { ClaimActor, ClaimProgress } from '@/domain/claim-progress';

const actorName: Record<ClaimActor, string> = { doctor: 'Doctor', mitra: 'Ayushman Mitra' };
const waitingOn: Record<ClaimActor, string> = { doctor: 'the doctor', mitra: 'the Ayushman Mitra' };
const stateText = { done: 'Done', todo: 'To do', attention: 'Check' } as const;

/** One view of the missing-detail loop, shown identically on the desk and doctor screens. */
export default function ClaimProgressStrip({ progress, viewer }: { progress: ClaimProgress; viewer: ClaimActor }) {
  const yourTurn = progress.next?.actor === viewer;
  return <div className="claim-progress" aria-label="Claim case progress" role="group">
    <ol className="claim-steps">
      {progress.steps.map((step, index) => <li key={step.id} className={`claim-step ${step.state}`} data-testid={`progress-${step.id}`}>
        <span className="claim-step-mark" aria-hidden="true">{step.state === 'done' ? '✓' : step.state === 'attention' ? '!' : index + 1}</span>
        <span className="claim-step-text"><strong>{step.label}</strong><small>{actorName[step.actor]} · {stateText[step.state]}</small></span>
      </li>)}
    </ol>
    {progress.next && <p className={`claim-next ${yourTurn ? 'yours' : 'theirs'}`} aria-live="polite">
      <strong>{progress.steps.every(step => step.state === 'done') ? 'Complete' : yourTurn ? 'Your turn' : `Waiting on ${waitingOn[progress.next.actor]}`}:</strong> {progress.next.text}
    </p>}
  </div>;
}
