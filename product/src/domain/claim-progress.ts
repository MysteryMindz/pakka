import type { ClaimItem } from './claims';

/** Who acts on a step of the claim-preparation loop. */
export type ClaimActor = 'doctor' | 'mitra';
export type ClaimStepState = 'done' | 'todo' | 'attention';
export interface ClaimStep { id: 'answer' | 'confirm' | 'attach' | 'review' | 'acknowledge'; label: string; actor: ClaimActor; state: ClaimStepState; }
export interface ClaimProgress { steps: ClaimStep[]; next: { actor: ClaimActor; text: string } | null; }

/**
 * The shared missing-detail loop, derived only from the checklist and the claim-pack output state.
 * It never upgrades a status: a step is done only when the checklist item it depends on says so.
 */
export function claimProgress(items: ClaimItem[], implantId: string, documentId: string, claimPack: 'not_created' | 'current' | 'stale'): ClaimProgress {
  const implant = items.find(item => item.id === implantId)?.status ?? 'missing';
  const document = items.find(item => item.id === documentId)?.status ?? 'missing';
  const checklistReady = items.length > 0 && items.every(item => item.status === 'ready');
  const steps: ClaimStep[] = [
    { id: 'answer', label: 'Doctor answers the focused question', actor: 'doctor', state: implant === 'missing' ? 'todo' : 'done' },
    { id: 'confirm', label: 'Doctor confirms the transcribed words', actor: 'doctor', state: implant === 'ready' ? 'done' : 'todo' },
    { id: 'attach', label: 'Mitra attaches the actual document', actor: 'mitra', state: document === 'missing' ? 'todo' : 'done' },
    { id: 'review', label: 'Mitra reviews what the document says', actor: 'mitra', state: document === 'ready' ? 'done' : document === 'conflict' ? 'attention' : 'todo' },
    { id: 'acknowledge', label: 'Doctor acknowledges this exact version', actor: 'doctor', state: checklistReady && claimPack === 'current' ? 'done' : 'todo' }
  ];
  return { steps, next: nextAction(implant, document, checklistReady, claimPack) };
}

function nextAction(implant: ClaimItem['status'], document: ClaimItem['status'], checklistReady: boolean, claimPack: string): ClaimProgress['next'] {
  if (document === 'conflict') return { actor: 'doctor', text: 'The reviewed document and the doctor’s detail disagree. The doctor checks the source and corrects the detail if needed.' };
  if (implant === 'missing') return { actor: 'doctor', text: 'Waiting for the doctor to answer the focused question.' };
  if (implant === 'proposed') return { actor: 'doctor', text: 'The doctor’s words are saved but not confirmed yet.' };
  if (document === 'missing') return { actor: 'mitra', text: 'Attach the actual document. A spoken mention does not count.' };
  if (document === 'present_unreviewed') return { actor: 'mitra', text: 'Open the attached file and record what it actually says.' };
  if (!checklistReady) return null;
  if (claimPack === 'stale') return { actor: 'doctor', text: 'The record changed after sign-off. The doctor acknowledges the new version.' };
  if (claimPack !== 'current') return { actor: 'doctor', text: 'Checklist complete. The doctor acknowledges this version before the pack is prepared.' };
  return { actor: 'mitra', text: 'Claim pack prepared for the hospital’s own filing. Pakka does not submit it.' };
}
