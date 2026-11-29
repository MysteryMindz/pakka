export interface CareInstruction {
  medicine: string;
  strength: string;
  tablets: number;
  timesPerDay: number;
  days: number;
  mealTiming?: 'before food' | 'after food';
  exactText: string;
}

const spokenNumbers: Record<string, number> = { one: 1, two: 2, three: 3 };

function numberFromWord(value: string): number {
  return spokenNumbers[value.toLowerCase()] ?? Number(value);
}

// Deliberately narrow demo grammar. Unrecognized clinical wording stays blank
// and must be reviewed by a doctor, never repaired by inference.
export function parseInstruction(exactText: string): CareInstruction | null {
  const words = exactText.trim();
  if (/\b(don't|do not|stop|avoid|never|maybe|perhaps|approximately|about|or|unless|if)\b/i.test(words)) return null;
  const match = /^take\s+([a-z][a-z0-9 -]{1,50}?)\s+(\d+(?:\.\d+)?)\s*(mg|mcg)\s*,?\s*(one|two|three|\d+)\s+tablets?\s+(once|twice|three times)\s+(?:a|per)\s+day\s+for\s+(one|two|three|\d+)\s+days?(?:\s+(before|after) food)?\.?$/i.exec(words);
  if (!match) return null;
  const [, medicine, amount, unit, tabletsWord, frequencyWord, daysWord, mealWord] = match;
  const tablets = numberFromWord(tabletsWord);
  const timesPerDay = { once: 1, twice: 2, 'three times': 3 }[frequencyWord.toLowerCase()];
  const days = numberFromWord(daysWord);
  if (!Number.isFinite(Number(amount)) || Number(amount) <= 0 || Number(amount) > 10000 || !Number.isInteger(tablets) || tablets < 1 || tablets > 10 || timesPerDay === undefined || !Number.isInteger(days) || days < 1 || days > 30) return null;
  const mealTiming: CareInstruction['mealTiming'] = mealWord
    ? (mealWord.toLowerCase() === 'before' ? 'before food' : 'after food') : undefined;
  return { medicine: medicine.trim(), strength: `${amount} ${unit.toLowerCase()}`, tablets, timesPerDay, days,
    ...(mealTiming ? { mealTiming } : {}), exactText };
}

export function readInstruction(value: string): CareInstruction | null {
  try {
    const data: unknown = JSON.parse(value);
    if (!data || typeof data !== 'object' || !('exactText' in data) || typeof data.exactText !== 'string') return null;
    const parsed = parseInstruction(data.exactText);
    return parsed && JSON.stringify(parsed) === JSON.stringify(data) ? parsed : null;
  } catch {
    return null;
  }
}

export function formatInstruction(instruction: CareInstruction): string {
  const count = { 1: 'one', 2: 'two', 3: 'three' }[instruction.tablets] ?? String(instruction.tablets);
  const frequency = { 1: 'once', 2: 'twice', 3: 'three times' }[instruction.timesPerDay];
  const duration = { 1: 'one', 2: 'two', 3: 'three' }[instruction.days] ?? String(instruction.days);
  return `Take ${count} ${instruction.tablets === 1 ? 'tablet' : 'tablets'} of ${instruction.medicine} ${instruction.strength} ${frequency} a day for ${duration} ${instruction.days === 1 ? 'day' : 'days'}${instruction.mealTiming ? ` ${instruction.mealTiming}` : ''}.`;
}
