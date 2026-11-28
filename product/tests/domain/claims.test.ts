import { describe, expect, it } from 'vitest';
import { applyFactCommand } from '../../src/domain/commands';
import { evaluateClaim, type AttachmentMeta, demoAngioplastyRule } from '../../src/domain/claims';
import { createEncounter } from '../../src/domain/model';

function withSize(value: string, confirmed = true) {
  const initial = createEncounter('SYN-IPD', 'inpatient');
  const proposed = applyFactCommand(initial, {
    type: 'propose', factId: 'implant-size', kind: 'implant_detail', value,
    source: { kind: 'staff_turn', id: 'spoken-1', exactText: `We placed a ${value} stent.` }, actorRole: 'doctor'
  }).encounter;
  return confirmed ? applyFactCommand(proposed, { type: 'confirm', factId: 'implant-size', actorRole: 'doctor' }).encounter : proposed;
}

const label: AttachmentMeta = {
  id: 'stent-label', name: 'synthetic-label.png', mime: 'image/png', sha256: 'a'.repeat(64), bytes: 68,
  uploadedRevision: 3, reviewedValue: null, reviewedBy: null, reviewedAt: null
};

describe('illustrative angioplasty claim checklist', () => {
  it('keeps a document missing when the doctor merely says it is attached', () => {
    const caseState = withSize('3 × 18 mm');
    const result = evaluateClaim(caseState, [], demoAngioplastyRule);
    expect(result.items).toMatchObject([
      { id: 'implant-size', status: 'ready' },
      { id: 'stent-label', status: 'missing' }
    ]);
    expect(result.ready).toBe(false);
  });

  it('shows uploaded evidence as unreviewed, then flags disagreement with a reviewed label', () => {
    const caseState = withSize('3 × 18 mm');
    expect(evaluateClaim(caseState, [label], demoAngioplastyRule).items[1].status).toBe('present_unreviewed');
    const checked = { ...label, reviewedValue: '3 × 28 mm', reviewedBy: 'demo-mitra', reviewedAt: '2026-11-28T10:00:00Z' };
    expect(evaluateClaim(caseState, [checked], demoAngioplastyRule).items[1].status).toBe('conflict');
    expect(evaluateClaim(caseState, [checked], demoAngioplastyRule).ready).toBe(false);
  });

  it('requires explicit doctor confirmation of a correction corroborated by the reviewed label', () => {
    const checked = { ...label, reviewedValue: '3 × 28 mm', reviewedBy: 'demo-mitra', reviewedAt: '2026-11-28T10:00:00Z' };
    let caseState = withSize('3 × 18 mm');
    caseState = applyFactCommand(caseState, { type: 'correct', factId: 'implant-size', value: '3 × 28 mm',
      source: { kind: 'staff_turn', id: 'spoken-2', exactText: 'Correction: 3 by 28 mm stent.' }, actorRole: 'doctor' }).encounter;
    expect(evaluateClaim(caseState, [checked], demoAngioplastyRule).ready).toBe(false);
    caseState = applyFactCommand(caseState, { type: 'confirm', factId: 'implant-size', actorRole: 'doctor' }).encounter;
    expect(evaluateClaim(caseState, [checked], demoAngioplastyRule).ready).toBe(true);
    expect(evaluateClaim(caseState, [], demoAngioplastyRule).ready).toBe(false);
  });

  it('does not open an automatic claim for an outpatient encounter', () => {
    expect(evaluateClaim(createEncounter('SYN-OPD', 'opd'), [], demoAngioplastyRule).ready).toBe(false);
  });
});
