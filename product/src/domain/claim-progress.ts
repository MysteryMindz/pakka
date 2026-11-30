import type { ClaimItem, ClaimItemStatus } from './claims';
import type { ClaimRule } from './claim-rules';

/** Who acts on a step of the claim-preparation loop. */
export type ClaimActor = 'doctor' | 'mitra';
export type ClaimStepState = 'done' | 'todo' | 'attention';
export interface ClaimStep { id: 'answer' | 'confirm' | 'attach' | 'review' | 'acknowledge'; label: string; actor: ClaimActor; state: ClaimStepState; }
export interface ClaimProgress { steps: ClaimStep[]; next: { actor: ClaimActor; text: string } | null; }

const plural = (count: number, one: string, many: string) => count === 1 ? one : many;

/**
 * The shared missing-detail loop for any package, derived only from the checklist and the claim-pack state.
 * It never upgrades a status: a step is done only when every checklist item it depends on says so.
 */
export function claimProgress(items: ClaimItem[], rule: Pick<ClaimRule, 'clinicalFacts' | 'documents'>, claimPack: 'not_created' | 'current' | 'stale'): ClaimProgress {
  const statusOf = (id: string): ClaimItemStatus => items.find(item => item.id === id)?.status ?? 'missing';
  const facts = rule.clinicalFacts.map(fact => statusOf(fact.id));
  const documents = rule.documents.map(document => statusOf(document.id));
  const checklistReady = items.length > 0 && items.every(item => item.status === 'ready');
  const steps: ClaimStep[] = [
    { id: 'answer', label: plural(facts.length, 'Doctor answers the focused question', 'Doctor answers the focused questions'), actor: 'doctor',
      state: facts.every(status => status !== 'missing') ? 'done' : 'todo' },
    { id: 'confirm', label: 'Doctor confirms the transcribed words', actor: 'doctor', state: facts.every(status => status === 'ready') ? 'done' : 'todo' },
    { id: 'attach', label: plural(documents.length, 'Mitra attaches the actual document', 'Mitra attaches the actual documents'), actor: 'mitra',
      state: documents.every(status => status !== 'missing') ? 'done' : 'todo' },
    { id: 'review', label: plural(documents.length, 'Mitra reviews what the document says', 'Mitra reviews what the documents say'), actor: 'mitra',
      state: documents.every(status => status === 'ready') ? 'done' : documents.includes('conflict') ? 'attention' : 'todo' },
    { id: 'acknowledge', label: 'Doctor acknowledges this exact version', actor: 'doctor', state: checklistReady && claimPack === 'current' ? 'done' : 'todo' }
  ];
  return { steps, next: nextAction(facts, documents, checklistReady, claimPack) };
}

function nextAction(facts: ClaimItemStatus[], documents: ClaimItemStatus[], checklistReady: boolean, claimPack: string): ClaimProgress['next'] {
  if (documents.includes('conflict')) return { actor: 'doctor', text: 'A reviewed document and the doctor’s detail disagree. The doctor checks the source and corrects the detail if needed.' };
  if (facts.includes('missing')) return { actor: 'doctor', text: plural(facts.filter(status => status === 'missing').length, 'Waiting for the doctor to answer the focused question.', 'Waiting for the doctor to answer the focused questions.') };
  if (facts.includes('proposed')) return { actor: 'doctor', text: 'The doctor’s words are saved but not confirmed yet.' };
  if (documents.includes('missing')) return { actor: 'mitra', text: 'Attach the actual document. A spoken mention does not count.' };
  if (documents.includes('present_unreviewed')) return { actor: 'mitra', text: 'Open the attached file and record what it actually says.' };
  if (!checklistReady) return null;
  if (claimPack === 'stale') return { actor: 'doctor', text: 'The record changed after sign-off. The doctor acknowledges the new version.' };
  if (claimPack !== 'current') return { actor: 'doctor', text: 'Checklist complete. The doctor acknowledges this version before the pack is prepared.' };
  return { actor: 'mitra', text: 'Claim pack prepared for the hospital’s own filing. Pakka does not submit it.' };
}
