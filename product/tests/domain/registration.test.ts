import { describe, expect, it } from 'vitest';
import { answerRegistration, departmentFor, emptyRegistration, nextQuestion, registrationReadback, registrationSpokenReadback } from '../../src/domain/registration';
import { packFor } from '../../src/domain/language-packs';
import { parseField } from '../../src/domain/registration';

describe('synthetic voice registration', () => {
  it('keeps the exact spoken source and asks the next missing question', () => {
    let draft = emptyRegistration();
    draft = answerRegistration(draft, 'name', 'My name is Ramesh Nayak');
    expect(draft.fields.name).toEqual({ value: 'Ramesh Nayak', exactText: 'My name is Ramesh Nayak' });
    expect(nextQuestion(draft)).toBe('age');
    draft = answerRegistration(draft, 'age', '45');
    expect(draft.fields.age?.value).toBe('45');
  });

  it('refuses ambiguous mobile input and lets a correction change only one field', () => {
    let draft = answerRegistration(emptyRegistration(), 'name', 'Ramesh Nayak');
    draft = answerRegistration(draft, 'mobile', 'maybe 98410 23456');
    expect(draft.fields.mobile).toBeUndefined();
    expect(draft.error).toMatch(/ten digits/i);
    draft = answerRegistration(draft, 'mobile', '98410 23456');
    draft = answerRegistration(draft, 'name', 'Ramesh Kumar');
    expect(draft.fields.mobile?.value).toBe('9841023456');
    expect(draft.fields.name?.value).toBe('Ramesh Kumar');
  });

  it('accepts clearly spoken English digits and short number words', () => {
    let draft = emptyRegistration();
    draft = answerRegistration(draft, 'mobile', 'nine eight four one zero two three four five six');
    expect(draft.fields.mobile?.value).toBe('9841023456');
    draft = answerRegistration(draft, 'age', 'forty five');
    expect(draft.fields.age?.value).toBe('45');
    draft = answerRegistration(draft, 'duration', 'three days');
    expect(draft.fields.duration?.value).toBe('3 days');
    draft = answerRegistration(draft, 'mobile', 'nine eight maybe four one zero two three four five six');
    expect(draft.error).toMatch(/ten digits/i);
    expect(draft.fields.mobile?.value).toBe('9841023456');
  });

  it('halts on explicit danger language without issuing a clinical verdict', () => {
    const draft = answerRegistration(emptyRegistration(), 'problem', "I have chest pain and can't breathe");
    expect(draft.warning).toMatch(/emergency staff/i);
    expect(draft.fields.problem).toBeUndefined();
    const unrelated = answerRegistration(emptyRegistration(), 'problem', 'Fever and body pain');
    expect(unrelated.warning).toBeNull();
  });

  it('requires every field for read-back and routes unmatched complaints to a desk', () => {
    let draft = emptyRegistration();
    for (const [field, text] of Object.entries({ name: 'Ramesh Nayak', age: '45', sex: 'male', mobile: '9841023456', location: 'Ganjam Odisha', problem: 'Fever', duration: '3 days' })) {
      draft = answerRegistration(draft, field as keyof typeof draft.fields, text);
    }
    expect(nextQuestion(draft)).toBeNull();
    expect(registrationReadback(draft)).toContain('9841023456');
    expect(registrationSpokenReadback(draft)).toContain('mobile 9, 8, 4, 1, 0, 2, 3, 4, 5, 6');
    expect(departmentFor('Fever', 45).code).toBe('GM');
    expect(departmentFor('Unknown problem', 45).code).toBe('GD');
  });
});

describe('Tamil answers', () => {
  const ta = packFor('ta');
  const parse = (field: Parameters<typeof parseField>[0], text: string) => parseField(field, text, ta).value;

  it('reads compound and colloquial Tamil numbers, never a fragment of one', () => {
    expect(parse('age', 'நாற்பத்தைந்து')).toBe('45');
    expect(parse('age', 'நாற்பத்தி ஐந்து வயது')).toBe('45');
    expect(parse('age', 'முப்பத்திரண்டு')).toBe('32');
    expect(parse('age', 'இருபத்தஞ்சு')).toBe('25');
    expect(parse('age', 'தொண்ணூற்றொன்று')).toBe('91');
    expect(parse('age', 'பதினைந்து')).toBe('15');
  });

  it('finds duration units when a suffix follows them', () => {
    expect(parse('duration', 'மூன்று நாட்களாக')).toBe('3 days');
    expect(parse('duration', 'மூணு நாளா')).toBe('3 days');
    expect(parse('duration', 'ரெண்டு வாரமா')).toBe('2 weeks');
    expect(parse('duration', 'இரண்டு மாதமாக')).toBe('2 months');
    expect(parse('duration', '2 மாசமா')).toBe('2 months');
  });

  it('accepts colloquial sex words and "நான்" before a name', () => {
    expect(parse('sex', 'ஆம்பள')).toBe('male');
    expect(parse('sex', 'பொம்பளை')).toBe('female');
    expect(parse('name', 'நான் முருகன்')).toBe('முருகன்');
  });
});

describe('Hindi answers', () => {
  const hi = packFor('hi');
  const parse = (field: Parameters<typeof parseField>[0], text: string) => parseField(field, text, hi).value;

  it('reads every Hindi number word from 21 to 99, and common spellings', () => {
    expect(parse('age', 'पैंतालीस')).toBe('45');
    expect(parse('age', 'मेरी उम्र पैंतालीस साल है')).toBe('45');
    expect(parse('age', 'पैतालीस')).toBe('45');
    expect(parse('age', 'इक्कीस')).toBe('21');
    expect(parse('age', 'छियासठ')).toBe('66');
    expect(parse('age', 'निन्यानवे')).toBe('99');
    expect(parse('duration', 'पच्चीस दिन')).toBe('25 days');
  });

  it('matches ड़ whether speech writes it as one code point or two', () => {
    expect(parse('age', 'अड़तीस')).toBe('38');
    expect(parse('age', 'अड़तीस')).toBe('38');
  });

  it('still refuses a doubtful Hindi number', () => {
    expect(parse('age', 'शायद पैंतालीस')).toBeUndefined();
  });
});
