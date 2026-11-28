import type { CareInstruction } from './instructions';

export type TeachBackSlot = 'medicine' | 'strength' | 'tablet count' | 'frequency' | 'duration';
export interface TeachBackComparison {
  status: 'discrepancy' | 'review_required' | 'details_repeated';
  matched: TeachBackSlot[];
  mismatches: TeachBackSlot[];
  missing: string[];
}
export interface TeachBackAttempt { text: string; planFactRevision: number; }

const countWords: Record<string, number> = { one: 1, two: 2, three: 3 };
const asNumber = (value: string): number => countWords[value.toLowerCase()] ?? Number(value);

export function compareTeachBack(plan: CareInstruction, text: string): TeachBackComparison {
  const reply = text.trim();
  if (/\b(don't|do not|stop|avoid|never|maybe|perhaps|or|unless|if)\b/i.test(reply)) {
    return { status: 'review_required', matched: [], mismatches: [], missing: ['Ambiguous or negated wording; clinician review needed'] };
  }

  const matched: TeachBackSlot[] = [];
  const mismatches: TeachBackSlot[] = [];
  const missing: string[] = [];
  const check = (slot: TeachBackSlot, heard: string | number | null, expected: string | number) => {
    if (heard === null) missing.push(slot);
    else if (heard === expected) matched.push(slot);
    else mismatches.push(slot);
  };

  const medicine = /\b([a-z][a-z0-9-]*)\s+\d+(?:\.\d+)?\s*(?:mg|mcg)\b/i.exec(reply)?.[1] ?? null;
  check('medicine', medicine?.toLowerCase() ?? null, plan.medicine.toLowerCase());
  const strength = /\b(\d+(?:\.\d+)?)\s*(mg|mcg)\b/i.exec(reply);
  check('strength', strength ? `${strength[1]} ${strength[2].toLowerCase()}` : null, plan.strength);
  const tablets = /\b(one|two|three|\d+)\s+tablets?\b/i.exec(reply);
  check('tablet count', tablets ? asNumber(tablets[1]) : null, plan.tablets);
  const frequency = /\b(once|twice|three times)\s+(?:a|per)\s+day\b/i.exec(reply);
  check('frequency', frequency ? ({ once: 1, twice: 2, 'three times': 3 }[frequency[1].toLowerCase()] ?? null) : null, plan.timesPerDay);
  const duration = /\b(?:for\s+)?(one|two|three|\d+)\s+days?\b/i.exec(reply);
  check('duration', duration ? asNumber(duration[1]) : null, plan.days);

  return { status: mismatches.length ? 'discrepancy' : missing.length ? 'review_required' : 'details_repeated', matched, mismatches, missing };
}

export function readTeachBackAttempt(value: string, sourceText: string | undefined, planFactRevision: number): TeachBackAttempt | null {
  try {
    const data: unknown = JSON.parse(value);
    if (!data || typeof data !== 'object' || !('text' in data) || !('planFactRevision' in data)) return null;
    if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 4000 || data.text !== sourceText || data.planFactRevision !== planFactRevision || !Number.isSafeInteger(data.planFactRevision)) return null;
    return { text: data.text, planFactRevision: data.planFactRevision as number };
  } catch { return null; }
}
