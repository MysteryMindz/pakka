import { describe, expect, it } from 'vitest';
import { answerCareQuestion } from '../../src/domain/care-questions';
import { parseInstruction } from '../../src/domain/instructions';

const instruction = parseInstruction('Take DemoMed 10 mg, one tablet three times a day for two days.')!;

describe('source-bounded care questions', () => {
  it('answers only narrow questions whose value is in the confirmed instruction', () => {
    expect(answerCareQuestion(instruction, 'How many days?')).toContain('two days');
    expect(answerCareQuestion(instruction, 'How many times a day?')).toContain('three times a day');
    expect(answerCareQuestion(instruction, 'Which medicine?')).toContain('DemoMed 10 mg');
  });

  it('does not infer food, future visits, interactions, or medical advice', () => {
    for (const words of ['Which tablet after food?', 'When is my next visit?', 'Can I take it with tea?',
      'How many days can I take it with alcohol?', 'Can I stop after one day?']) {
      expect(answerCareQuestion(instruction, words)).toBeNull();
    }
  });

  it('answers meal timing only from explicit doctor-confirmed words', () => {
    const withFood = parseInstruction('Take DemoMed 10 mg, one tablet three times a day for two days after food.')!;
    expect(answerCareQuestion(withFood, 'Which tablet after food?')).toContain('DemoMed 10 mg');
    expect(answerCareQuestion(withFood, 'Which tablet before food?')).toBeNull();
    expect(answerCareQuestion(instruction, 'Which tablet after food?')).toBeNull();
  });
});
