// Repeat-back ("teach-back") check against a multi-medicine care plan (docs/api-contract-phase2.md P3, P5).
// A signal for the doctor only: it marks slots as repeated, different or missing in this attempt.
// It never decides that a patient "understood".
import type { MedicineItem } from './care-plan';
import { packFor } from './language-packs';
import { isLanguageCode, type LanguageCode, type LanguagePack } from './languages';
import { normalizeText, tokens } from './text';

export type TeachBackSlot = 'medicine' | 'strength' | 'dose' | 'frequency' | 'food' | 'duration';
export interface MedicineTeachBack { factId: string; name: string; repeated: TeachBackSlot[]; different: TeachBackSlot[]; missing: TeachBackSlot[]; }
export type TeachBackResult = 'details_repeated' | 'difference' | 'review_required';
export interface PlanTeachBack { result: TeachBackResult; resultText: string; perMedicine: MedicineTeachBack[]; }

export const TEACHBACK_TEXT: Record<TeachBackResult, string> = {
  details_repeated: 'Key details repeated in this attempt',
  difference: 'Difference for doctor review',
  review_required: 'Details missing; doctor review needed',
};

interface Vocabulary {
  numbers: Record<string, number>;
  times: Set<string>;
  frequency: Record<string, number>;
  before: string[];
  after: string[];
  tablets: Set<string>;
  units: Record<'day' | 'week' | 'month', string[]>;
  doubt: Set<string>;
}

/** The patient's language plus English, since patients often mix English medical words in. */
function vocabulary(language: LanguageCode): Vocabulary {
  const packs: LanguagePack[] = language === 'en' ? [packFor('en')] : [packFor(language), packFor('en')];
  const merge = <T>(pick: (pack: LanguagePack) => T[]) => packs.flatMap(pick);
  return {
    numbers: Object.assign({}, ...packs.map(pack => pack.words.numbers).reverse()),
    times: new Set(merge(pack => pack.words.timesWords)),
    frequency: Object.assign({}, ...packs.map(pack => pack.words.frequencyWords).reverse()),
    before: merge(pack => pack.words.beforeFood).map(normalizeText),
    after: merge(pack => pack.words.afterFood).map(normalizeText),
    tablets: new Set(merge(pack => pack.words.tabletWords)),
    units: {
      day: merge(pack => pack.words.durationUnits.day), week: merge(pack => pack.words.durationUnits.week),
      month: merge(pack => pack.words.durationUnits.month),
    },
    doubt: new Set(merge(pack => pack.words.hedges)),
  };
}

const numberOf = (word: string | undefined, vocab: Vocabulary): number | null => {
  if (word === undefined) return null;
  if (/^\d+(\.\d+)?$/.test(word)) return Number(word);
  return vocab.numbers[word] ?? null;
};

const unitOf = (word: string, vocab: Vocabulary): 'day' | 'week' | 'month' | null =>
  (['day', 'week', 'month'] as const).find(unit => vocab.units[unit].some(item => word === item || (item.length >= 2 && word.startsWith(item)))) ?? null;

function frequencies(words: string[], vocab: Vocabulary): number[] {
  const found: number[] = [];
  words.forEach((word, index) => {
    if (vocab.frequency[word] !== undefined) found.push(vocab.frequency[word]);
    if (vocab.times.has(word)) {
      const count = numberOf(words[index - 1], vocab);
      if (count !== null) found.push(count);
    }
  });
  return [...new Set(found)];
}

function durations(words: string[], vocab: Vocabulary): { count: number; unit: string }[] {
  const found: { count: number; unit: string }[] = [];
  words.forEach((word, index) => {
    const unit = unitOf(word, vocab);
    const count = numberOf(words[index - 1], vocab);
    if (unit && count !== null) found.push({ count, unit });
  });
  return found;
}

function doses(words: string[], vocab: Vocabulary): number[] {
  const found: number[] = [];
  words.forEach((word, index) => {
    const count = numberOf(words[index - 1], vocab);
    if (vocab.tablets.has(word) && count !== null) found.push(count);
  });
  return [...new Set(found)];
}

function compareOne(item: MedicineItem, factId: string, segment: string, mentioned: boolean, vocab: Vocabulary): MedicineTeachBack {
  const result: MedicineTeachBack = { factId, name: item.name, repeated: [], different: [], missing: [] };
  const mark = (slot: TeachBackSlot, state: 'repeated' | 'different' | 'missing') => result[state].push(slot);
  const words = tokens(segment);
  const text = ` ${normalizeText(segment)} `;

  mark('medicine', mentioned ? 'repeated' : 'missing');

  if (item.strength) {
    const value = /^(\d+(?:\.\d+)?)/.exec(item.strength)?.[1];
    const numbers = words.filter(word => /^\d+(\.\d+)?$/.test(word));
    if (value && numbers.includes(value)) mark('strength', 'repeated');
    else if (words.some((word, index) => /^(mg|mcg|milligram|milligrams)$/.test(word) && numberOf(words[index - 1], vocab) !== null)) mark('strength', 'different');
    else mark('strength', 'missing');
  }

  if (item.dose) {
    const said = doses(words, vocab);
    mark('dose', said.length === 0 ? 'missing' : said.length === 1 && said[0] === item.dose.count ? 'repeated' : 'different');
  }

  if (item.timesPerDay !== null) {
    const said = frequencies(words, vocab);
    mark('frequency', said.length === 0 ? 'missing' : said.length === 1 && said[0] === item.timesPerDay ? 'repeated' : 'different');
  }

  if (item.mealTiming === 'before food' || item.mealTiming === 'after food') {
    const before = vocab.before.some(phrase => text.includes(` ${phrase}`));
    const after = vocab.after.some(phrase => text.includes(` ${phrase}`));
    const expectBefore = item.mealTiming === 'before food';
    if (!before && !after) mark('food', 'missing');
    else if (before && after) mark('food', 'different');
    else mark('food', before === expectBefore ? 'repeated' : 'different');
  } else if (item.mealTiming === 'with food') {
    mark('food', 'missing'); // "with food" has no reviewed repeat-back phrases yet; the doctor checks it
  }

  if (item.duration) {
    const said = durations(words, vocab);
    if (said.length === 0) mark('duration', 'missing');
    else mark('duration', said.some(entry => entry.count === item.duration!.count && entry.unit === item.duration!.unit) && said.length === 1 ? 'repeated' : 'different');
  }
  return result;
}

/** Compares one attempt with every medicine in the plan, splitting the words at each medicine's name. */
export function comparePlanTeachBack(medicines: { factId: string; item: MedicineItem }[], attempt: string, language: LanguageCode): PlanTeachBack {
  const vocab = vocabulary(language);
  const normal = normalizeText(attempt);
  const positions = medicines.map(entry => {
    const name = normalizeText(entry.item.name);
    const at = name ? ` ${normal}`.indexOf(` ${name}`) : -1;
    return { ...entry, at };
  });
  const perMedicine = positions.map(entry => {
    if (medicines.length === 1) return compareOne(entry.item, entry.factId, normal, entry.at >= 0, vocab);
    if (entry.at < 0) {
      const result = compareOne(entry.item, entry.factId, '', false, vocab);
      return { ...result, missing: [...result.missing, ...result.repeated], repeated: [] };
    }
    const next = positions.filter(other => other.at > entry.at).map(other => other.at).sort((a, b) => a - b)[0];
    return compareOne(entry.item, entry.factId, normal.slice(entry.at, next ?? normal.length), true, vocab);
  });
  const doubtful = tokens(attempt).some(word => vocab.doubt.has(word));
  const result: TeachBackResult = perMedicine.some(entry => entry.different.length) ? 'difference'
    : doubtful || perMedicine.some(entry => entry.missing.length) ? 'review_required' : 'details_repeated';
  return { result, resultText: TEACHBACK_TEXT[result], perMedicine };
}

export interface TeachBackAttemptValue { text: string; language: LanguageCode; playbackRevision: number; }

/** The stored attempt, or null if it is not the new shape or its text is not its own source words. */
export function readPlanTeachBackAttempt(value: string, sourceText: string | undefined): TeachBackAttemptValue | null {
  try {
    const data = JSON.parse(value) as Partial<TeachBackAttemptValue>;
    if (typeof data.text !== 'string' || !data.text.trim() || data.text.length > 2000 || data.text !== sourceText) return null;
    if (!isLanguageCode(data.language)) return null;
    if (!Number.isSafeInteger(data.playbackRevision) || (data.playbackRevision as number) < 0) return null;
    return { text: data.text, language: data.language, playbackRevision: data.playbackRevision as number };
  } catch {
    return null;
  }
}
