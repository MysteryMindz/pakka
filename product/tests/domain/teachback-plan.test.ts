import { describe, expect, it } from 'vitest';
import { parseMedicine, type MedicineItem } from '../../src/domain/care-plan';
import { comparePlanTeachBack } from '../../src/domain/teachback-plan';

const paracetamol = parseMedicine('Paracetamol 500 mg one tablet three times a day after food for 5 days')!;
const pantoprazole = parseMedicine('Pantoprazole 40 mg once daily before food for 5 days')!;
const plan = (...items: MedicineItem[]) => items.map((item, index) => ({ factId: `care-medicine-${index + 1}`, item }));

describe('repeat-back against a multi-medicine plan', () => {
  it('marks every slot repeated for a full English repeat-back, and never says "understood"', () => {
    const result = comparePlanTeachBack(plan(paracetamol), 'I take one tablet of paracetamol 500 three times a day after food for five days', 'en');
    expect(result).toMatchObject({ result: 'details_repeated', resultText: 'Key details repeated in this attempt' });
    expect(result.perMedicine[0]).toMatchObject({ repeated: ['medicine', 'strength', 'dose', 'frequency', 'food', 'duration'], different: [], missing: [] });
    expect(JSON.stringify(result)).not.toMatch(/understood/i);
  });

  it('catches "twice" where the plan says three times', () => {
    const result = comparePlanTeachBack(plan(paracetamol), 'paracetamol 500, one tablet twice a day after food for 5 days', 'en');
    expect(result).toMatchObject({ result: 'difference', resultText: 'Difference for doctor review' });
    expect(result.perMedicine[0].different).toEqual(['frequency']);
  });

  it('reads Hindi and Tamil repeat-backs with their own number, times and food words', () => {
    const hindi = comparePlanTeachBack(plan(paracetamol), 'पैरासिटामोल एक गोली दिन में तीन बार खाने के बाद 5 दिन', 'hi');
    expect(hindi.perMedicine[0]).toMatchObject({ different: [], repeated: expect.arrayContaining(['dose', 'frequency', 'food', 'duration']) });
    // The Latin drug name cannot be matched in Devanagari yet, so it is "missing", never "different".
    expect(hindi.perMedicine[0].missing).toEqual(['medicine', 'strength']);
    expect(hindi.result).toBe('review_required');
    const tamil = comparePlanTeachBack(plan(paracetamol), 'paracetamol ஒரு மாத்திரை இரண்டு வேளை சாப்பாட்டுக்குப் பிறகு', 'ta');
    expect(tamil.perMedicine[0].different).toEqual(['frequency']);
    expect(tamil.perMedicine[0].missing).toContain('duration');
  });

  it('splits the words per medicine and reports a medicine that was not repeated at all', () => {
    const both = comparePlanTeachBack(plan(paracetamol, pantoprazole),
      'paracetamol 500 one tablet three times a day after food for 5 days, pantoprazole 40 once a day after food for 5 days', 'en');
    expect(both.perMedicine[0].different).toEqual([]);
    expect(both.perMedicine[1].different).toEqual(['food']);
    const one = comparePlanTeachBack(plan(paracetamol, pantoprazole), 'paracetamol 500 one tablet three times a day after food for 5 days', 'en');
    expect(one.perMedicine[1]).toMatchObject({ repeated: [], missing: ['medicine', 'strength', 'frequency', 'food', 'duration'] });
    expect(one.result).toBe('review_required');
  });

  it('needs doctor review when the patient hedges, even if every number matches', () => {
    const result = comparePlanTeachBack(plan(paracetamol), 'maybe paracetamol 500 one tablet three times a day after food for 5 days', 'en');
    expect(result.result).toBe('review_required');
  });
});
