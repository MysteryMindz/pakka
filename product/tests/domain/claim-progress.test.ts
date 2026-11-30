import { describe, expect, it } from 'vitest';
import { claimProgress } from '../../src/domain/claim-progress';
import type { ClaimItem, ClaimItemStatus } from '../../src/domain/claims';

const items = (implant: ClaimItemStatus, document: ClaimItemStatus): ClaimItem[] => [
  { id: 'implant-size', label: 'Doctor-confirmed stent size', status: implant, detail: '' },
  { id: 'stent-label', label: 'Actual stent label document', status: document, detail: '' }
];
const states = (implant: ClaimItemStatus, document: ClaimItemStatus, pack: 'not_created' | 'current' | 'stale' = 'not_created') =>
  claimProgress(items(implant, document), { clinicalFacts: [{ id: 'implant-size' }], documents: [{ id: 'stent-label' }] } as never, pack);

describe('shared claim-case progress', () => {
  it('starts with the doctor answering and nothing done', () => {
    const progress = states('missing', 'missing');
    expect(progress.steps.every(step => step.state === 'todo')).toBe(true);
    expect(progress.next?.actor).toBe('doctor');
  });

  it('does not count proposed words as confirmed', () => {
    const progress = states('proposed', 'missing');
    expect(progress.steps.find(step => step.id === 'answer')?.state).toBe('done');
    expect(progress.steps.find(step => step.id === 'confirm')?.state).toBe('todo');
    expect(progress.next?.text).toMatch(/not confirmed/);
  });

  it('keeps an attached but unreviewed document out of done and hands it to the Mitra', () => {
    const progress = states('ready', 'present_unreviewed');
    expect(progress.steps.find(step => step.id === 'attach')?.state).toBe('done');
    expect(progress.steps.find(step => step.id === 'review')?.state).toBe('todo');
    expect(progress.next?.actor).toBe('mitra');
  });

  it('flags a conflict for the doctor to check the source', () => {
    const progress = states('ready', 'conflict');
    expect(progress.steps.find(step => step.id === 'review')?.state).toBe('attention');
    expect(progress.next?.actor).toBe('doctor');
  });

  it('needs the doctor to acknowledge a ready checklist, and again when the pack goes stale', () => {
    expect(states('ready', 'ready').next?.actor).toBe('doctor');
    expect(states('ready', 'ready', 'stale').next?.text).toMatch(/changed after sign-off/);
    expect(states('ready', 'ready', 'stale').steps.find(step => step.id === 'acknowledge')?.state).toBe('todo');
  });

  it('never marks acknowledgment done when the checklist is not ready, even if a pack exists', () => {
    expect(states('ready', 'missing', 'current').steps.find(step => step.id === 'acknowledge')?.state).toBe('todo');
  });

  it('says the pack is prepared, never submitted or approved, once complete', () => {
    const progress = states('ready', 'ready', 'current');
    expect(progress.steps.every(step => step.state === 'done')).toBe(true);
    expect(progress.next?.text).toMatch(/does not submit/);
    expect(progress.next?.text).not.toMatch(/approv/i);
  });
});
