import { describe, expect, it } from 'vitest';
import { parseCareSentence, type CareItem } from '../../src/domain/care-plan';
import { answerPlanQuestion } from '../../src/domain/care-plan-questions';

const sentences = [
  'Tab Paracetamol 500 mg one tablet three times a day after food for 5 days',
  'Pantoprazole 40 mg once daily before food for 2 weeks',
  'CBC and urine routine today',
  'Come back immediately if bleeding from gums',
  'No alcohol',
  'Review after 5 days in Room 14',
];
const entries = sentences.flatMap(sentence => parseCareSentence(sentence))
  .map((item: CareItem, index) => ({ factId: `care-${item.type}-${index + 1}`, item }));
const ask = (question: string) => answerPlanQuestion(entries, question);

describe('care questions answered only from the confirmed plan (P7)', () => {
  it('answers food timing, duration, frequency and dose, citing the doctor\'s own words', () => {
    expect(ask('Which tablet after food?')).toMatchObject({ answer: 'The confirmed plan says after food: Paracetamol 500 mg.',
      sourceText: sentences[0] });
    expect(ask('which medicine before food')?.answer).toContain('Pantoprazole 40 mg');
    expect(ask('How many days for pantoprazole?')?.answer).toBe('The confirmed plan says to take Pantoprazole 40 mg for two weeks.');
    expect(ask('How many times a day do I take paracetamol?')?.answer).toBe('The confirmed plan says Paracetamol 500 mg three times a day.');
    expect(ask('How many tablets of paracetamol?')?.answer).toBe('The confirmed plan says one tablet of Paracetamol 500 mg each time.');
  });

  it('answers tests, next visit, what to avoid and warning signs', () => {
    expect(ask('What tests do I need?')?.answer).toBe('The confirmed plan lists these tests: CBC today, urine routine today.');
    expect(ask('When is my next visit?')?.answer).toBe('Next visit: Review after 5 days in Room 14.');
    expect(ask('What should I avoid?')?.answer).toBe('Your doctor said: No alcohol.');
    expect(ask('What are the warning signs?')?.answer).toContain('Come back immediately if bleeding from gums');
  });

  it('never guesses: an unnamed medicine with two in the plan, or anything off-plan, goes to the doctor', () => {
    expect(ask('How many days do I take it?')).toBeNull();
    expect(ask('Can I drink tea?')).toBeNull();
    expect(ask('Is this cancer?')).toBeNull();
    expect(answerPlanQuestion(entries.filter(entry => entry.item.type !== 'followup'), 'When is my next visit?')).toBeNull();
  });
});
