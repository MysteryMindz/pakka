// Patient questions answered only from the confirmed, published care plan (docs/api-contract-phase2.md P7).
// Phase 2 understands a small set of English questions; anything else is saved for the doctor.
import { canonicalQuestion } from './care-language';
import { formatCareItem, type CareItem, type MedicineItem } from './care-plan';
import { normalizeText } from './text';

export interface PlanAnswer { answer: string; factIds: string[]; sourceText: string; }
interface Entry { factId: string; item: CareItem; }

const countWord = (n: number) => ({ 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five' } as Record<number, string>)[n] ?? String(n);
const timesWord = (n: number) => ({ 1: 'once', 2: 'twice', 3: 'three times', 4: 'four times' } as Record<number, string>)[n] ?? `${n} times`;
const medName = (item: MedicineItem) => [item.name, item.strength].filter(Boolean).join(' ');

function answer(entries: Entry[], text: string): PlanAnswer {
  return { answer: text, factIds: entries.map(entry => entry.factId), sourceText: [...new Set(entries.map(entry => entry.item.exactText))].join(' / ') };
}

/** The medicine a question names, or the only medicine when the plan has exactly one. */
function namedMedicine(question: string, medicines: (Entry & { item: MedicineItem })[]): (Entry & { item: MedicineItem }) | null {
  const named = medicines.filter(entry => ` ${question} `.includes(` ${normalizeText(entry.item.name)} `));
  if (named.length === 1) return named[0];
  return named.length === 0 && medicines.length === 1 ? medicines[0] : null;
}

/** Hindi, Tamil and Hinglish questions are read through their English form (care-language.ts). */
export function answerPlanQuestion(entries: Entry[], exactQuestion: string): PlanAnswer | null {
  const question = normalizeText(canonicalQuestion(exactQuestion)).replace(/\s+/g, ' ');
  if (!question) return null;
  const medicines = entries.filter((entry): entry is Entry & { item: MedicineItem } => entry.item.type === 'medicine');
  const of = (type: CareItem['type']) => entries.filter(entry => entry.item.type === type);

  const food = /^(?:which|what) (?:tablet|tablets|medicine|medicines|pill|pills)(?: (?:do|should) i take)? (before|after) (?:food|eating|meals?)$/.exec(question);
  if (food) {
    const matching = medicines.filter(entry => entry.item.mealTiming === `${food[1]} food`);
    if (!matching.length) return null;
    return answer(matching, `The confirmed plan says ${food[1]} food: ${matching.map(entry => medName(entry.item)).join(', ')}.`);
  }

  if (/^(?:what|which) (?:medicines|tablets|medicine) (?:do|should) i take$/.test(question) && medicines.length) {
    return answer(medicines, `The confirmed plan has ${medicines.length === 1 ? 'one medicine' : `${countWord(medicines.length)} medicines`}: ${medicines.map(entry => medName(entry.item)).join(', ')}.`);
  }

  if (/^(?:for )?how (?:many days|long)\b/.test(question)) {
    const target = namedMedicine(question, medicines);
    if (!target?.item.duration) return null;
    const d = target.item.duration;
    return answer([target], `The confirmed plan says to take ${medName(target.item)} for ${countWord(d.count)} ${d.unit}${d.count === 1 ? '' : 's'}.`);
  }

  if (/^how (?:many times|often)\b/.test(question)) {
    const target = namedMedicine(question, medicines);
    if (!target?.item.timesPerDay) return null;
    return answer([target], `The confirmed plan says ${medName(target.item)} ${timesWord(target.item.timesPerDay)} a day${target.item.schedule ? ` (${target.item.schedule})` : ''}.`);
  }

  if (/^how many (?:tablets|tablet|capsules|pills)\b/.test(question)) {
    const target = namedMedicine(question, medicines);
    if (!target?.item.dose) return null;
    return answer([target], `The confirmed plan says ${countWord(target.item.dose.count)} ${target.item.dose.form}${target.item.dose.count > 1 ? 's' : ''} of ${medName(target.item)} each time.`);
  }

  if (/^(?:what|which) tests?\b/.test(question)) {
    const tests = of('test');
    if (!tests.length) return null;
    return answer(tests, `The confirmed plan lists these tests: ${tests.map(entry => entry.item.type === 'test' ? [entry.item.name, entry.item.when].filter(Boolean).join(' ') : '').join(', ')}.`);
  }

  if (/^(?:when is my next (?:visit|appointment)|when (?:should|do) i come back|when is my follow ?up|when should i return)$/.test(question)) {
    const followups = of('followup');
    if (!followups.length) return null;
    return answer(followups, followups.map(entry => formatCareItem(entry.item)).join(' '));
  }

  if (/^what (?:should|must) i avoid$|^what should i not (?:do|eat|take)$/.test(question)) {
    const avoid = of('avoid');
    if (!avoid.length) return null;
    return answer(avoid, avoid.map(entry => formatCareItem(entry.item)).join(' '));
  }

  if (/^(?:what are the )?warning signs$|^when should i (?:go to (?:the )?emergency|come back (?:immediately|at once))$/.test(question)) {
    const warnings = of('warning');
    if (!warnings.length) return null;
    return answer(warnings, warnings.map(entry => formatCareItem(entry.item)).join(' '));
  }

  return null;
}
