import { describe, expect, it } from 'vitest';
import { applyFactCommand, currentFact } from '../../src/domain/commands';
import { createEncounter } from '../../src/domain/model';

const spokenSource = {
  kind: 'staff_turn' as const,
  id: 'turn-1',
  exactText: 'The stent was three by eighteen millimetres.'
};

describe('source-linked facts', () => {
  it('keeps a spoken proposal unconfirmed with its exact source words', () => {
    const result = applyFactCommand(createEncounter('SYN-IPD', 'inpatient'), {
      type: 'propose', factId: 'stent-size', kind: 'implant_detail', value: '3 × 18 mm', source: spokenSource, actorRole: 'doctor'
    });
    expect(result.encounter.revision).toBe(1);
    expect(currentFact(result.encounter, 'stent-size')).toMatchObject({
      status: 'proposed', value: '3 × 18 mm', source: spokenSource, revision: 1
    });
    expect(result.invalidated).toContain('claim_pack');
  });

  it('requires a doctor to confirm a clinical or implant fact', () => {
    const proposed = applyFactCommand(createEncounter('SYN-IPD', 'inpatient'), {
      type: 'propose', factId: 'stent-size', kind: 'implant_detail', value: '3 × 18 mm', source: spokenSource, actorRole: 'doctor'
    }).encounter;
    expect(() => applyFactCommand(proposed, {
      type: 'confirm', factId: 'stent-size', actorRole: 'mitra'
    })).toThrow(/doctor/i);
    const confirmed = applyFactCommand(proposed, {
      type: 'confirm', factId: 'stent-size', actorRole: 'doctor'
    }).encounter;
    expect(currentFact(confirmed, 'stent-size')).toMatchObject({ status: 'confirmed', revision: 2 });
  });

  it('preserves prior revisions and invalidates dependent output after correction', () => {
    const proposed = applyFactCommand(createEncounter('SYN-IPD', 'inpatient'), {
      type: 'propose', factId: 'dose-frequency', kind: 'clinical_instruction', value: 'three times daily', source: spokenSource, actorRole: 'doctor'
    }).encounter;
    const confirmed = applyFactCommand(proposed, {
      type: 'confirm', factId: 'dose-frequency', actorRole: 'doctor'
    }).encounter;
    const correctionSource = { kind: 'staff_turn' as const, id: 'turn-2', exactText: 'Correction: twice daily.' };
    const corrected = applyFactCommand(confirmed, {
      type: 'correct', factId: 'dose-frequency', value: 'twice daily', source: correctionSource, actorRole: 'doctor'
    });
    expect(corrected.encounter.facts.filter(fact => fact.id === 'dose-frequency')).toHaveLength(3);
    expect(currentFact(corrected.encounter, 'dose-frequency')).toMatchObject({
      status: 'proposed', value: 'twice daily', source: correctionSource, revision: 3
    });
    expect(corrected.encounter.facts[1]).toMatchObject({ status: 'confirmed', value: 'three times daily' });
    expect(corrected.invalidated).toEqual(['patient_playback', 'teachback']);
  });
});
