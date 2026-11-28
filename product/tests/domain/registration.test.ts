import { describe, expect, it } from 'vitest';
import { answerRegistration, departmentFor, emptyRegistration, nextQuestion, registrationReadback, registrationSpokenReadback } from '../../src/domain/registration';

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
