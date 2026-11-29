import { describe, expect, it } from 'vitest';
import { formatInstruction, parseInstruction, readInstruction } from '../../src/domain/instructions';

describe('reviewed synthetic care instruction', () => {
  it('extracts only a complete, explicit instruction and preserves its source words', () => {
    const words = 'Take DemoMed 10 mg, one tablet three times a day for two days.';
    const proposal = parseInstruction(words);
    expect(proposal).toEqual({
      medicine: 'DemoMed', strength: '10 mg', tablets: 1, timesPerDay: 3, days: 2,
      exactText: words
    });
    expect(formatInstruction(proposal!)).toBe('Take one tablet of DemoMed 10 mg three times a day for two days.');
    expect(readInstruction(JSON.stringify(proposal))).toEqual(proposal);
  });

  it('does not extract negated, uncertain, or incomplete medical directions', () => {
    expect(parseInstruction('Do not take DemoMed 10 mg, one tablet three times a day for two days.')).toBeNull();
    expect(parseInstruction('Take maybe DemoMed 10 mg, one tablet three times a day for two days.')).toBeNull();
    expect(parseInstruction('Take DemoMed 10 mg, one tablet three times a day.')).toBeNull();
    expect(parseInstruction('Take DemoMed 10 mg, one tablet twice or three times a day for two days.')).toBeNull();
  });

  it('records meal timing only when the doctor states it explicitly', () => {
    const words = 'Take DemoMed 10 mg, one tablet three times a day for two days after food.';
    const parsed = parseInstruction(words);
    expect(parsed?.mealTiming).toBe('after food');
    expect(formatInstruction(parsed!)).toContain('after food');
    expect(readInstruction(JSON.stringify(parsed))).toEqual(parsed);
    expect(parseInstruction('Take DemoMed 10 mg, one tablet three times a day for two days around food.')).toBeNull();
  });

  it('rejects malformed stored instruction data before patient playback', () => {
    expect(readInstruction('{"medicine":"DemoMed"}')).toBeNull();
    expect(readInstruction('not json')).toBeNull();
  });
});
