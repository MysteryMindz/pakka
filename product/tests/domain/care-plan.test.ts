import { describe, expect, it } from 'vitest';
import {
  currentCarePlan, formatCareItem, parseCareSentence, parseMedicine, parseTests, planBlockers,
  type CareItem, type MedicineItem,
} from '../../src/domain/care-plan';
import { applyFactCommand } from '../../src/domain/commands';
import { createEncounter } from '../../src/domain/model';
import { doseGuard, structureNotes } from '../../src/domain/notes';

describe('medicine parsing from dictated words', () => {
  it('reads numeric frequencies and dictation punctuation without changing the source words', () => {
    const words = 'Paracetamol 500 mg: 1 tablet 3 times a day after food for 5 days.';
    expect(parseMedicine(words)).toMatchObject({
      name: 'Paracetamol', strength: '500 mg', dose: { count: 1, form: 'tablet' }, timesPerDay: 3,
      mealTiming: 'after food', duration: { count: 5, unit: 'day' }, unparsed: [], exactText: words.slice(0, -1),
    });
    expect(structureNotes(words)).toMatchObject({ proposals: [{ item: { type: 'medicine', timesPerDay: 3 }, sentence: words }], unrecognised: [] });
    expect(doseGuard(words, ['Paracetamol'])).toContainEqual(expect.objectContaining({ kind: 'frequency', text: '3 times a day' }));
    expect(parseMedicine('Paracetamol 500 mg 3 times a day twice daily for 5 days')).toBeNull();
  });

  it('reads plain and shorthand dictation without adding anything', () => {
    expect(parseMedicine('Paracetamol 650 mg one tablet three times a day after food for 3 days.')).toMatchObject({
      name: 'Paracetamol', strength: '650 mg', dose: { count: 1, form: 'tablet' }, timesPerDay: 3,
      mealTiming: 'after food', duration: { count: 3, unit: 'day' }, unparsed: [],
    });
    const shorthand = parseMedicine('Tab paracetamol 650 TDS after food x 3 days')!;
    expect(shorthand).toMatchObject({ name: 'paracetamol', strength: '650', dose: null, timesPerDay: 3, duration: { count: 3, unit: 'day' } });
    expect(parseMedicine('Amoxicillin 500 mg 1-0-1 for five days')).toMatchObject({ timesPerDay: 2, schedule: '1-0-1', duration: { count: 5, unit: 'day' } });
    expect(parseMedicine('Pantoprazole 40 mg twice daily before food for 2 weeks')).toMatchObject({ timesPerDay: 2, mealTiming: 'before food', duration: { count: 2, unit: 'week' } });
    expect(parseMedicine('Cetirizine 10 mg once daily at night')).toMatchObject({ timesPerDay: 1, duration: null, unparsed: ['at', 'night'] });
  });

  it('refuses negations, hedges, conflicting frequencies and missing frequency', () => {
    expect(parseMedicine('Do not take aspirin')).toBeNull();
    expect(parseMedicine('Paracetamol 650 if needed')).toBeNull();
    expect(parseMedicine('Paracetamol 650 twice or three times a day')).toBeNull();
    expect(parseMedicine('Paracetamol 650 OD TDS')).toBeNull();
    expect(parseMedicine('Paracetamol 650 mg for 3 days')).toBeNull();
  });
});

describe('other dictated items', () => {
  it('splits several tests from one sentence and recognises warnings, avoid and follow-up', () => {
    expect(parseTests('CBC and dengue NS1 test')?.map(item => item.name)).toEqual(['CBC', 'dengue NS1']);
    expect(parseCareSentence('Come back immediately if bleeding from gums')[0]).toMatchObject({ type: 'warning' });
    expect(parseCareSentence('No alcohol')[0]).toMatchObject({ type: 'avoid', text: 'No alcohol' });
    expect(parseCareSentence('Review after 3 days in Room 14 with reports')[0]).toMatchObject({
      type: 'followup', after: { count: 3, unit: 'day' }, place: 'Room 14',
    });
    expect(parseCareSentence('review with reports')).toEqual([]);
  });
});

describe('structuring Wispr Flow notes', () => {
  const notes = 'Viral fever, rule out dengue. Paracetamol 650 mg one tablet three times a day after food for 3 days. '
    + 'Cetirizine 10 mg once daily for 5 days. CBC and dengue NS1 test. Come back immediately if bleeding from gums. '
    + 'No painkillers other than paracetamol. Review after 3 days in Room 14.';

  it('proposes every item, keeps its own sentence, and hands back what it could not read', () => {
    const result = structureNotes(notes);
    expect(result.proposals.map(p => p.item.type)).toEqual(['medicine', 'medicine', 'test', 'test', 'warning', 'avoid', 'followup']);
    expect(result.unrecognised).toEqual(['Viral fever, rule out dengue.']);
    expect(result.proposals[2].sentence).toBe('CBC and dengue NS1 test.');
  });

  it('splits a comma-dictated line only when every piece is readable', () => {
    const result = structureNotes('Paracetamol 650 TDS after food 3 days, CBC and NS1 test, review after 3 days');
    expect(result.proposals.map(p => p.item.type)).toEqual(['medicine', 'test', 'test', 'followup']);
    expect(result.unrecognised).toEqual([]);
  });

  it('highlights every number, drug, frequency, duration, meal timing and negation', () => {
    const text = 'Paracetamol 650 mg TDS after food for 3 days. Do not take ibuprofen.';
    const spans = doseGuard(text, ['Paracetamol']).map(span => [span.kind, span.text]);
    expect(spans).toEqual([
      ['drug', 'Paracetamol'], ['number', '650 mg'], ['frequency', 'TDS'], ['meal', 'after food'],
      ['duration', 'for 3 days'], ['negation', 'Do not'],
    ]);
  });
});

describe('care facts in the visit record', () => {
  const medicine = parseMedicine('Paracetamol 650 mg one tablet three times a day after food for 3 days')!;
  const test = parseTests('CBC test')![0];
  const doctor = 'doctor' as const;
  const propose = (factId: string, kind: string, item: CareItem, words = item.exactText) => ({
    type: 'propose' as const, factId, kind, value: JSON.stringify(item), actorRole: doctor,
    source: { kind: 'staff_turn' as const, id: `turn-${factId}`, exactText: words },
  });

  it('accepts an item only when it is exactly what its source words say', () => {
    let encounter = createEncounter('SYN-IPD', 'inpatient');
    encounter = applyFactCommand(encounter, propose('care-medicine-1', 'care_medicine', medicine)).encounter;
    const edited: MedicineItem = { ...medicine, timesPerDay: 2 };
    expect(() => applyFactCommand(encounter, propose('care-medicine-2', 'care_medicine', edited))).toThrow(/source words/);
    expect(() => applyFactCommand(encounter, propose('care-test-1', 'care_medicine', test))).toThrow(/source words/);
    expect(() => applyFactCommand(encounter, { ...propose('care-test-1', 'care_test', test), actorRole: 'mitra' as const })).toThrow(/doctor/);
  });

  it('blocks publishing until every item is confirmed and complete, and withdraws cleanly', () => {
    let encounter = createEncounter('SYN-IPD', 'inpatient');
    encounter = applyFactCommand(encounter, propose('care-medicine-1', 'care_medicine', medicine)).encounter;
    encounter = applyFactCommand(encounter, propose('care-test-1', 'care_test', test)).encounter;
    expect(planBlockers(currentCarePlan(encounter))).toHaveLength(2);
    encounter = applyFactCommand(encounter, { type: 'confirm', factId: 'care-medicine-1', actorRole: doctor }).encounter;
    const withdrawn = applyFactCommand(encounter, { type: 'withdraw', factId: 'care-test-1', actorRole: doctor });
    expect(withdrawn.invalidated).toEqual(['patient_playback', 'teachback']);
    const plan = currentCarePlan(withdrawn.encounter);
    expect(plan.entries.map(entry => entry.factId)).toEqual(['care-medicine-1']);
    expect(planBlockers(plan)).toEqual([]);
    expect(formatCareItem(plan.entries[0].item)).toBe('Take one tablet of Paracetamol 650 mg three times a day after food for three days.');
  });

  it('does not let a medicine with a missing duration be published', () => {
    const openEnded = parseMedicine('Cetirizine 10 mg once daily')!;
    let encounter = createEncounter('SYN-IPD', 'inpatient');
    encounter = applyFactCommand(encounter, propose('care-medicine-1', 'care_medicine', openEnded)).encounter;
    encounter = applyFactCommand(encounter, { type: 'confirm', factId: 'care-medicine-1', actorRole: doctor }).encounter;
    expect(planBlockers(currentCarePlan(encounter))).toEqual(['care-medicine-1: duration']);
  });
});
