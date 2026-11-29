// Multi-item care plan (Round 2 plan B6), parsed only from the doctor's exact words.
// Every slot the doctor did not say stays null; nothing is inferred. A doctor must confirm each
// item before any of it reaches a patient, and items are stored as separate facts.
import { canonicalCareText, isLocalAvoid, isLocalWarning } from './care-language';
import type { Encounter, Fact } from './model';

export const careItemTypes = ['medicine', 'test', 'warning', 'avoid', 'followup'] as const;
export type CareItemType = typeof careItemTypes[number];
export type DurationUnit = 'day' | 'week' | 'month';
export interface Count { count: number; unit: DurationUnit; }

export interface MedicineItem {
  type: 'medicine';
  name: string;
  /** As said, e.g. "650 mg" or "650" (no unit is ever added). */
  strength: string | null;
  dose: { count: number; form: string } | null;
  timesPerDay: number | null;
  /** Morning-noon-night pattern if dictated, e.g. "1-0-1". */
  schedule: string | null;
  mealTiming: 'before food' | 'after food' | 'with food' | null;
  duration: Count | null;
  /** Words the parser could not place; shown to the doctor, never spoken. */
  unparsed: string[];
  exactText: string;
}
export interface TestItem { type: 'test'; name: string; when: string | null; exactText: string; }
export interface WarningItem { type: 'warning'; text: string; exactText: string; }
export interface AvoidItem { type: 'avoid'; text: string; exactText: string; }
export interface FollowUpItem { type: 'followup'; after: Count | null; place: string | null; text: string; exactText: string; }
export type CareItem = MedicineItem | TestItem | WarningItem | AvoidItem | FollowUpItem;

export const careFactKind = (type: CareItemType) => `care_${type}` as const;
export function isCareKind(kind: string): boolean {
  return careItemTypes.some(type => careFactKind(type) === kind);
}

// ---- Words ------------------------------------------------------------------------------------

const numberWords: Record<string, number> = {
  half: 0.5, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30,
};
const NUMBER = '(\\d+(?:\\.\\d+)?|half|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|twenty|thirty)';
const toNumber = (word: string): number => numberWords[word.toLowerCase()] ?? Number(word);

const NEGATION = /\b(don'?t|do not|does not|stop|avoid|never|no more|not)\b/i;
const HEDGE = /\b(maybe|perhaps|approximately|about|around|or|unless|probably|if needed|sos|as needed)\b/i;

function clean(text: string): string {
  return text.normalize('NFC').replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim().replace(/[.;!।]+$/, '').trim();
}

function unitOf(word: string): DurationUnit | null {
  const lower = word.toLowerCase();
  if (lower.startsWith('day')) return 'day';
  if (lower.startsWith('week')) return 'week';
  if (lower.startsWith('month')) return 'month';
  return null;
}

// ---- Medicine ---------------------------------------------------------------------------------

// Most specific first: "twice daily" must be consumed before the bare "daily" (once) pattern runs.
const FREQUENCY: [RegExp, number][] = [
  [/\bfour times\s+(?:a|per|every)\s+day\b|\bfour times daily\b|\bqid\b|\bqds\b/i, 4],
  [/\b(thrice|three times)\s+(?:a|per|every)\s+day\b|\b(thrice|three times) daily\b|\btds\b|\btid\b/i, 3],
  [/\b(twice|two times)\s+(?:a|per|every)\s+day\b|\btwice daily\b|\bbd\b|\bbid\b/i, 2],
  [/\b(once|one time)\s+(?:a|per|every)\s+day\b|\bonce daily\b|\bod\b|\bdaily\b|\bevery day\b/i, 1],
];

/**
 * Parses one dictated medicine sentence, e.g. "Paracetamol 650 mg one tablet three times a day after
 * food for 3 days" or "Tab paracetamol 650 TDS after food x 3 days". Returns null for anything with
 * a negation or hedge (those become avoid items or stay for the doctor), or with no frequency at all.
 */
export function parseMedicine(exactText: string): MedicineItem | null {
  const original = clean(exactText);
  // Hindi, Tamil and Hinglish phrases are read through their English form; the doctor's words are what is kept.
  const text = clean(canonicalCareText(original));
  if (!text || original.length > 300 || NEGATION.test(text) || HEDGE.test(text)) return null;
  let rest = ` ${text} `;
  const take = (pattern: RegExp): RegExpMatchArray | null => {
    const match = rest.match(pattern);
    if (match) rest = rest.replace(match[0], ' ');
    return match;
  };

  let timesPerDay: number | null = null;
  let schedule: string | null = null;
  const pattern = take(/\s(\d)\s*-\s*(\d)\s*-\s*(\d)\s/);
  if (pattern) {
    schedule = `${pattern[1]}-${pattern[2]}-${pattern[3]}`;
    timesPerDay = [pattern[1], pattern[2], pattern[3]].filter(part => part !== '0').length || null;
  }
  for (const [regex, count] of FREQUENCY) {
    if (take(regex)) {
      if (timesPerDay !== null && timesPerDay !== count) return null; // two different frequencies said
      timesPerDay = count;
    }
  }
  if (timesPerDay === null) return null;

  const mealMatch = take(/\b(before|after|with)\s+(food|meals?|eating|breakfast|dinner)\b/i);
  const mealTiming = mealMatch ? (`${mealMatch[1].toLowerCase()} food` as MedicineItem['mealTiming']) : null;

  const durationMatch = take(new RegExp(`\\b(?:for|x)?\\s*${NUMBER}\\s+(days?|weeks?|months?)\\b`, 'i'));
  const duration = durationMatch ? { count: toNumber(durationMatch[1]), unit: unitOf(durationMatch[2])! } : null;

  const doseMatch = take(new RegExp(`\\b${NUMBER}\\s+(tablets?|tabs?|capsules?|caps?|teaspoons?|spoons?|ml|puffs?|drops?)\\b`, 'i'));
  const singular = (form: string) => form === 'ml' ? form : form.replace(/^tabs?$/, 'tablet').replace(/^caps?$/, 'capsule').replace(/s$/, '');
  const dose = doseMatch ? { count: toNumber(doseMatch[1]), form: singular(doseMatch[2].toLowerCase()) } : null;

  rest = rest.replace(/^\s*(take|tab\.?|tablet|cap\.?|capsule|syrup|give|start)\s+/i, ' ');
  // Names may be written in any script ("पैरासिटामोल"); they are inserted verbatim, never translated.
  const nameMatch = rest.match(/^\s*(\p{L}[\p{L}\p{M}-]*(?:\s+\p{L}[\p{L}\p{M}-]*){0,3}?)\s+(\d+(?:\.\d+)?)\s*(mg|mcg|g|ml|iu|units?)?(?![\p{L}\p{M}])/iu)
    ?? rest.match(/^\s*(\p{L}[\p{L}\p{M}-]*(?:\s+\p{L}[\p{L}\p{M}-]*){0,2})(?![\p{L}\p{M}])/iu);
  if (!nameMatch) return null;
  const name = nameMatch[1].trim();
  if (/^(take|tablet|tablets|one|two|three|and|then)$/i.test(name)) return null;
  const strength = nameMatch[2] ? `${nameMatch[2]}${nameMatch[3] ? ` ${nameMatch[3].toLowerCase()}` : ''}` : null;
  rest = rest.replace(nameMatch[0], ' ');

  if (duration && (!Number.isInteger(duration.count) || duration.count < 1 || duration.count > 365)) return null;
  if (dose && (dose.count <= 0 || dose.count > 10)) return null;

  const fillers = new Set(['and', 'a', 'an', 'of', 'the', 'then', 'for', 'x', 'to', 'be', 'taken', 'take', 'tablet', 'tab', 'orally', 'by', 'mouth', ',']);
  const unparsed = rest.split(/[\s,]+/).filter(word => word && !fillers.has(word.toLowerCase()));
  return { type: 'medicine', name, strength, dose, timesPerDay, schedule, mealTiming, duration, unparsed, exactText: original };
}

/** Slots a patient must hear before a medicine can be published. */
export function missingMedicineSlots(item: MedicineItem): string[] {
  const missing: string[] = [];
  if (item.timesPerDay === null) missing.push('frequency');
  if (item.duration === null) missing.push('duration');
  if (item.unparsed.length) missing.push(`unclear words: ${item.unparsed.join(' ')}`);
  return missing;
}

// ---- Other item types -------------------------------------------------------------------------

const TEST_WORDS = /\b(tests?|cbc|x-?ray|scan|ultrasound|usg|ecg|ekg|echo|ns1|lft|kft|rft|urine|blood sugar|hba1c|lipid profile)\b/i;

/** "CBC and dengue NS1 test" → two test items with the same exact sentence. */
export function parseTests(exactText: string): TestItem[] | null {
  const original = clean(exactText);
  const text = clean(canonicalCareText(original));
  if (!TEST_WORDS.test(text) || NEGATION.test(text) || HEDGE.test(text)) return null;
  const whenMatch = text.match(/\b(today|tomorrow|tonight|now|this evening|tomorrow morning|before the next visit)\b/i);
  const when = whenMatch ? whenMatch[1].toLowerCase() : null;
  const body = text.replace(/^(please\s+)?(get|do|send for|order|advise|advised)\s+(a\s+|an\s+)?/i, '')
    .replace(/\b(today|tomorrow morning|tomorrow|tonight|now|this evening|before the next visit)\b/ig, ' ');
  const names = body.split(/\s*,\s*|\s+and\s+/i)
    .map(part => part.replace(/\b(blood\s+)?tests?\b/ig, '').replace(/\breports?\b/ig, '').replace(/\s+/g, ' ').trim())
    .filter(Boolean);
  if (!names.length || names.some(name => !/^[A-Za-z0-9][A-Za-z0-9 .\-/]{0,39}$/.test(name))) return null;
  return names.map(name => ({ type: 'test', name, when, exactText: original }));
}

export function parseFollowUp(exactText: string): FollowUpItem | null {
  const original = clean(exactText);
  const text = clean(canonicalCareText(original));
  const match = text.match(new RegExp(`\\b(review|follow[- ]?up|come back|return|revisit)\\b.*?\\b(?:after|in)\\s+${NUMBER}\\s+(days?|weeks?|months?)\\b`, 'i'));
  if (!match || HEDGE.test(text) || (text !== original && NEGATION.test(text))) return null;
  const count = toNumber(match[2]);
  if (!Number.isInteger(count) || count < 1) return null;
  const place = text.match(/\b(?:in|at|to)\s+((?:room|opd|counter|ward)\s+[A-Za-z0-9-]+)/i)?.[1] ?? null;
  // The doctor's own words are what the patient is shown.
  return { type: 'followup', after: { count, unit: unitOf(match[3])! }, place, text: original, exactText: original };
}

export function parseWarning(exactText: string): WarningItem | null {
  const text = clean(exactText);
  // Hindi, Tamil and Hinglish: a condition and a "come back now / emergency" phrase (care-language.ts).
  if (isLocalWarning(text)) return { type: 'warning', text, exactText: text };
  if (!/^(come back|return|go to (the )?emergency|rush to|report)\b.*\b(if|when|immediately|at once)\b/i.test(text)
    && !/^if\b.*\b(come back|return|emergency)\b/i.test(text)) return null;
  return { type: 'warning', text, exactText: text };
}

export function parseAvoid(exactText: string): AvoidItem | null {
  const text = clean(exactText);
  if (isLocalAvoid(text)) return { type: 'avoid', text, exactText: text };
  if (!/^(do not|don'?t|avoid|no|never|stop)\b/i.test(text)) return null;
  return { type: 'avoid', text, exactText: text };
}

/** All items one sentence states, tried in a fixed order. Empty when nothing is recognised. */
export function parseCareSentence(exactText: string): CareItem[] {
  const followup = parseFollowUp(exactText);
  if (followup) return [followup];
  const warning = parseWarning(exactText);
  if (warning) return [warning];
  const avoid = parseAvoid(exactText);
  if (avoid) return [avoid];
  const medicine = parseMedicine(exactText);
  if (medicine) return [medicine];
  return parseTests(exactText) ?? [];
}

/** A stored value is valid only if it is exactly what its own source words parse to. */
export function readCareItem(value: string, sourceText: string | undefined): CareItem | null {
  if (!sourceText) return null;
  try {
    const data: unknown = JSON.parse(value);
    const expected = JSON.stringify(data);
    return parseCareSentence(sourceText).find(item => JSON.stringify(item) === expected) ?? null;
  } catch {
    return null;
  }
}

/** Throws unless a care fact's value is a valid item for its kind and its exact source words. */
export function validateCareFact(kind: string, value: string, sourceText: string | undefined): void {
  const item = readCareItem(value, sourceText);
  if (!item || careFactKind(item.type) !== kind) {
    throw new Error('A care plan item must be exactly what its source words say; re-dictate or correct the words');
  }
}

// ---- Plan from the visit record ---------------------------------------------------------------

export interface PlanEntry { factId: string; fact: Fact; item: CareItem; confirmed: boolean; }
export interface CarePlan { entries: PlanEntry[]; invalid: string[]; }

/** The current care plan: latest version of each care fact, withdrawn items left out. */
export function currentCarePlan(encounter: Encounter): CarePlan {
  const latest = new Map<string, Fact>();
  for (const fact of encounter.facts) if (isCareKind(fact.kind)) latest.set(fact.id, fact);
  const entries: PlanEntry[] = [];
  const invalid: string[] = [];
  for (const [factId, fact] of latest) {
    if (fact.status === 'withdrawn') continue;
    const item = readCareItem(fact.value, fact.source.exactText);
    if (!item) { invalid.push(factId); continue; }
    entries.push({ factId, fact, item, confirmed: fact.status === 'confirmed' });
  }
  return { entries, invalid };
}

/** Reasons the plan cannot be published yet; empty means ready. */
export function planBlockers(plan: CarePlan): string[] {
  const blockers: string[] = [];
  if (!plan.entries.length) blockers.push('The care plan has no items');
  for (const id of plan.invalid) blockers.push(`${id}: stored value does not match its source words`);
  for (const entry of plan.entries) {
    if (!entry.confirmed) blockers.push(`${entry.factId}: not yet confirmed by the doctor`);
    if (entry.item.type === 'medicine') {
      for (const slot of missingMedicineSlots(entry.item)) blockers.push(`${entry.factId}: ${slot}`);
    }
  }
  return blockers;
}

// ---- English playback (the only reviewed pack today) ------------------------------------------

const countWord = (n: number) => ({ 0.5: 'half a', 1: 'one', 2: 'two', 3: 'three', 4: 'four', 5: 'five' } as Record<number, string>)[n] ?? String(n);
const timesWord = (n: number) => ({ 1: 'once', 2: 'twice', 3: 'three times', 4: 'four times' } as Record<number, string>)[n] ?? `${n} times`;
const durationText = (d: Count) => `${countWord(d.count)} ${d.unit}${d.count === 1 ? '' : 's'}`;

export function formatCareItem(item: CareItem): string {
  if (item.type === 'medicine') {
    const dose = item.dose ? `${countWord(item.dose.count)} ${item.dose.form}${item.dose.count > 1 && item.dose.form !== 'ml' ? 's' : ''} of ` : '';
    const strength = item.strength ? ` ${item.strength}` : '';
    const schedule = item.schedule ? ` (${item.schedule})` : '';
    const meal = item.mealTiming ? ` ${item.mealTiming}` : '';
    const duration = item.duration ? ` for ${durationText(item.duration)}` : '';
    return `Take ${dose}${item.name}${strength} ${timesWord(item.timesPerDay!)} a day${schedule}${meal}${duration}.`;
  }
  if (item.type === 'test') return `Test: ${item.name}${item.when ? `, ${item.when}` : ''}.`;
  if (item.type === 'followup') return `Next visit: ${item.text}.`;
  if (item.type === 'warning') return `Warning from your doctor: ${item.text}.`;
  return `Your doctor said: ${item.text}.`;
}
