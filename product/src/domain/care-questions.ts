import type { CareInstruction } from './instructions';

/** Answers a deliberately small set of questions from the reviewed instruction only. */
export function answerCareQuestion(instruction: CareInstruction, exactQuestion: string): string | null {
  const question = exactQuestion.trim().toLowerCase().replace(/[?.!]+$/, '').replace(/\s+/g, ' ');
  if (/^(?:for )?how many days(?: (?:do|should) i take (?:it|the medicine))?$/.test(question)) {
    return `The confirmed instruction says to take ${instruction.medicine} ${instruction.strength} for ${instruction.days === 1 ? 'one day' : `${instruction.days === 2 ? 'two' : instruction.days === 3 ? 'three' : instruction.days} days`}.`;
  }
  if (/^how many times (?:a|per) day(?: (?:do|should) i take (?:it|the medicine))?$/.test(question)) {
    const times = { 1: 'once', 2: 'twice', 3: 'three times' }[instruction.timesPerDay];
    return `The confirmed instruction says ${times} a day.`;
  }
  if (/^how many tablets(?: (?:do|should) i take)?$/.test(question)) {
    return `The confirmed instruction says ${instruction.tablets} ${instruction.tablets === 1 ? 'tablet' : 'tablets'} each time.`;
  }
  if (/^(?:which|what) medicine(?: (?:do|should) i take)?$/.test(question)) {
    return `The confirmed instruction names ${instruction.medicine} ${instruction.strength}.`;
  }
  const foodQuestion = /^(?:which|what) (?:tablet|medicine) (before|after) food$/.exec(question);
  if (foodQuestion) {
    return instruction.mealTiming === `${foodQuestion[1]} food`
      ? `The confirmed instruction names ${instruction.medicine} ${instruction.strength} ${instruction.mealTiming}.`
      : null;
  }
  if (/^what strength(?: is (?:it|the medicine))?$/.test(question)) {
    return `The confirmed instruction gives the strength as ${instruction.strength}.`;
  }
  return null;
}
