import { describe, expect, it } from 'vitest';
import { compareTeachBack, readTeachBackAttempt } from '../../src/domain/teachback';
import { parseInstruction } from '../../src/domain/instructions';

const plan = parseInstruction('Take DemoMed 10 mg, one tablet three times a day for two days.')!;

describe('patient repeat-back comparison', () => {
  it('flags a wrong frequency without declaring comprehension', () => {
    const result = compareTeachBack(plan, 'DemoMed 10 mg, one tablet twice a day for two days.');
    expect(result.status).toBe('discrepancy');
    expect(result.mismatches).toContain('frequency');
    expect(result.matched).toContain('medicine');
  });

  it('reports exact key details repeated, not that the patient understood', () => {
    const result = compareTeachBack(plan, 'DemoMed 10 mg, one tablet three times a day for two days.');
    expect(result.status).toBe('details_repeated');
    expect(result.mismatches).toEqual([]);
    expect(result.missing).toEqual([]);
  });

  it('requires review for missing or negated details', () => {
    expect(compareTeachBack(plan, 'DemoMed 10 mg, one tablet for two days.').missing).toContain('frequency');
    expect(compareTeachBack(plan, 'Do not take DemoMed 10 mg, one tablet three times a day for two days.').status).toBe('review_required');
  });

  it('rejects an attempt whose text or plan version differs from its source', () => {
    expect(readTeachBackAttempt(JSON.stringify({ text: 'Hello', planFactRevision: 2 }), 'Hello', 2)).toEqual({ text: 'Hello', planFactRevision: 2 });
    expect(readTeachBackAttempt(JSON.stringify({ text: 'Hello', planFactRevision: 2 }), 'Changed', 2)).toBeNull();
    expect(readTeachBackAttempt(JSON.stringify({ text: 'Hello', planFactRevision: 2 }), 'Hello', 3)).toBeNull();
  });
});
