import { describe, expect, it } from 'vitest';
import { parseVitals, readingKey } from '../../src/domain/vitals';

const values = (text: string, age: number | null = 45) => parseVitals(text, age).readings.map(reading => [reading.kind, reading.value, reading.unit]);

describe('nurse vitals parsing (B10, V1–V2)', () => {
  it('reads x and multiplication-sign BP separators emitted by dictation, but never repairs extra numbers', () => {
    for (const words of ['BP 130 x 70', 'BP 130×70', 'BP 130 X 70', 'BP 130 / 70']) {
      const parsed = parseVitals(words, 45);
      expect(parsed.problems).toEqual([]);
      expect(parsed.readings).toMatchObject([{ kind: 'bp', value: '130/70', exactText: words }]);
    }
    expect(parseVitals('BP 30 130 x 70', 45).readings).toEqual([]);
    expect(parseVitals('BP about 130 x 70', 45).problems).not.toEqual([]);
  });

  it('splits one dictation into readings with their own words, in a fixed order', () => {
    const parse = parseVitals('BP 130 by 80, pulse 88, temperature 99.4, SpO2 97%, weight 62.5 kg and sugar 140.', 45);
    expect(parse.readings.map(reading => [reading.kind, reading.value, reading.unit, reading.unitSaid, reading.exactText])).toEqual([
      ['bp', '130/80', 'mmHg', false, 'BP 130 by 80'],
      ['pulse', '88', '/min', false, 'pulse 88'],
      ['temperature', '99.4', '°F', false, 'temperature 99.4'],
      ['spo2', '97', '%', true, 'SpO2 97%'],
      ['weight', '62.5', 'kg', true, 'weight 62.5 kg'],
      ['sugar', '140', 'mg/dL', false, 'sugar 140'],
    ]);
    expect(parse).toMatchObject({ problems: [], unparsed: [], rangeChecked: true, urgent: false });
  });

  it('reads the usual ways of saying each reading, in English, Hindi and Tamil, without commas', () => {
    expect(values('blood pressure 120/70 heart rate 72 RR 18 height 158 cm')).toEqual([
      ['bp', '120/70', 'mmHg'], ['pulse', '72', '/min'], ['rr', '18', '/min'], ['height', '158', 'cm']]);
    expect(values('बीपी 140 बाय 90, नब्ज़ 96, वजन 70 किलो')).toEqual([['bp', '140/90', 'mmHg'], ['pulse', '96', '/min'], ['weight', '70', 'kg']]);
    expect(values('பிபி 110/70, பல்ஸ் 80, சுகர் 160')).toEqual([['bp', '110/70', 'mmHg'], ['pulse', '80', '/min'], ['sugar', '160', 'mg/dL']]);
    expect(values('बीपी १३० बाय ८०')).toEqual([['bp', '130/80', 'mmHg']]); // Indian-script digits
    expect(values('o2 sat 96, temp 38.2 C')).toEqual([['temperature', '38.2', '°C'], ['spo2', '96', '%']]);
  });

  it('never guesses: hedges, repeats, impossible numbers and unclear units are refused', () => {
    const parse = parseVitals('BP about 130 by 80, pulse 88, pulse 92, SpO2 120, temp 75, weight sixty', 45);
    expect(parse.readings).toEqual([]);
    expect(parse.problems.map(problem => [problem.kind, problem.message])).toEqual([
      ['bp', 'Say the exact blood pressure, without "about".'],
      ['pulse', 'The pulse was said more than once; say it once.'],
      ['pulse', 'The pulse was said more than once; say it once.'],
      ['spo2', '120 is not a possible oxygen saturation; check it and say it again.'],
      ['temperature', '75 is not a possible temperature; check it and say it again.'],
      ['weight', 'No number was heard for the weight.'],
    ]);
    expect(parseVitals('BP 80 by 130', 45).problems[0].message).toMatch(/not a possible blood pressure/);
    expect(parseVitals('BP 130', 45).problems[0].message).toMatch(/two numbers/);
    expect(parseVitals('बीपी लगभग 130 बाय 80', 45).problems[0].message).toContain('लगभग');
    expect(parseVitals('patient looks tired, BP 120/80', 45).unparsed).toEqual(['patient looks tired']);
  });

  it('labels readings against usual adult ranges for the doctor, never as a diagnosis', () => {
    const parse = parseVitals('BP 150/95, pulse 72, temp 101.2, SpO2 88, sugar 60, weight 70', 45);
    expect(parse.readings.map(reading => [reading.kind, reading.flag])).toEqual([
      ['bp', 'high'], ['pulse', 'normal'], ['temperature', 'high'], ['spo2', 'urgent'], ['weight', null], ['sugar', 'low']]);
    expect(parse.urgent).toBe(true);
    expect(parse.readings.find(reading => reading.kind === 'spo2')!.flagText).toBe(
      'Far outside the usual adult range (95 to 100%): tell the doctor now. For the doctor; not a diagnosis.');
    expect(parseVitals('BP 185/100', 45).readings[0].flag).toBe('urgent');
    expect(parseVitals('temp 40.1 C', 45).readings[0].flag).toBe('urgent');
  });

  it('applies no adult ranges to children or an unknown age', () => {
    for (const age of [6, null]) {
      const parse = parseVitals('pulse 120, SpO2 85', age);
      expect(parse).toMatchObject({ rangeChecked: false, urgent: false });
      expect(parse.readings.every(reading => reading.flag === null && reading.flagText === null)).toBe(true);
    }
  });

  it('compares saved readings by kind, value and unit in order', () => {
    const parse = parseVitals('BP 130/80, pulse 88', 45);
    expect(readingKey(parse.readings)).toBe(readingKey([{ kind: 'bp', value: '130/80', unit: 'mmHg' }, { kind: 'pulse', value: '88', unit: '/min' }]));
    expect(readingKey(parse.readings)).not.toBe(readingKey([{ kind: 'bp', value: '130/80', unit: 'mmHg' }, { kind: 'pulse', value: '89', unit: '/min' }]));
  });
});
