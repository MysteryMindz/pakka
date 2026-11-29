// Doctor notes (typically dictated with Wispr Flow) → proposed care items + a dose guard.
// Nothing here confirms anything: the doctor reviews every proposal and every highlighted span.
import { LOCAL_GUARD_PATTERNS, needsCanonical } from './care-language';
import { parseCareSentence, type CareItem } from './care-plan';

export interface ProposedItem { item: CareItem; sentence: string; }
export interface StructuredNotes {
  proposals: ProposedItem[];
  /** Sentences the rules could not read; the doctor enters these by hand or re-dictates. */
  unrecognised: string[];
}

const MAX_NOTES = 4000;

/** Splits on sentence ends and new lines; commas are split only when every piece is recognised. */
export function structureNotes(notes: string): StructuredNotes {
  const text = notes.normalize('NFC').slice(0, MAX_NOTES);
  // The Devanagari full stop (।) ends a sentence too.
  const sentences = text.split(/(?<=[.;!?।])\s+|\n+|;\s*/).map(part => part.trim()).filter(Boolean);
  const proposals: ProposedItem[] = [];
  const unrecognised: string[] = [];
  for (const sentence of sentences) {
    // A comma line ("Paracetamol 650 TDS 3 days, CBC test, review after 3 days") is read piece by piece,
    // but only if every piece is readable; otherwise the commas belong to one item ("650 mg, one tablet").
    const pieces = sentence.split(/\s*,\s*/).filter(Boolean);
    const parsed = pieces.map(piece => ({ piece, items: parseCareSentence(piece) }));
    if (pieces.length > 1 && parsed.every(entry => entry.items.length)) {
      for (const entry of parsed) for (const item of entry.items) proposals.push({ item, sentence: entry.piece });
      continue;
    }
    const whole = parseCareSentence(sentence);
    if (whole.length) for (const item of whole) proposals.push({ item, sentence });
    else unrecognised.push(sentence);
  }
  return { proposals, unrecognised };
}

// ---- Dose guard -------------------------------------------------------------------------------

export type GuardKind = 'number' | 'drug' | 'frequency' | 'duration' | 'meal' | 'negation';
export interface GuardSpan { kind: GuardKind; text: string; start: number; end: number; }

const GUARD_PATTERNS: [GuardKind, RegExp][] = [
  ['negation', /\b(don'?t|do not|does not|stop|avoid|never|no more|not|no)\b/gi],
  ['frequency', /\b(once|twice|thrice|(?:one|two|three|four) times)\s+(?:a|per|every)\s+day\b|\b(?:once|twice|thrice) daily\b|\b(od|bd|bid|tds|tid|qid|qds|daily|sos)\b|\b\d\s*-\s*\d\s*-\s*\d\b/gi],
  ['duration', /\b(?:for|x)?\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten|fourteen|thirty)\s+(?:days?|weeks?|months?)\b/gi],
  ['meal', /\b(before|after|with)\s+(food|meals?|eating|breakfast|dinner)\b|\bempty stomach\b/gi],
  ['number', /\b\d+(?:\.\d+)?\s*(?:mg|mcg|g|ml|iu|units?)?\b|\b(half|one|two|three|four|five|six|seven|eight|nine|ten)\b/gi],
];

/**
 * Every span the doctor must check before anything is spoken: numbers, drug names, frequencies,
 * durations, food timing and negations. Overlaps keep the earlier, more specific kind.
 */
export function doseGuard(text: string, drugNames: string[] = []): GuardSpan[] {
  const spans: GuardSpan[] = [];
  const overlaps = (start: number, end: number) => spans.some(span => start < span.end && end > span.start);
  const add = (kind: GuardKind, start: number, end: number) => {
    const raw = text.slice(start, end);
    const lead = raw.length - raw.trimStart().length;
    const trimmedStart = start + lead;
    const trimmedEnd = trimmedStart + raw.trim().length;
    if (trimmedEnd > trimmedStart && !overlaps(trimmedStart, trimmedEnd)) {
      spans.push({ kind, text: text.slice(trimmedStart, trimmedEnd), start: trimmedStart, end: trimmedEnd });
    }
  };
  for (const name of drugNames) {
    const escaped = name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    // Letter edges for every script: \b only knows ASCII letters, so it misses "पैरासिटामोल".
    for (const match of text.matchAll(new RegExp(`(?<![\\p{L}\\p{M}])${escaped}(?![\\p{L}\\p{M}])`, 'giu'))) add('drug', match.index!, match.index! + match[0].length);
  }
  // Hindi, Tamil and Hinglish phrases first (they are longer and more specific), then the English patterns.
  if (needsCanonical(text)) {
    for (const [kind, regex] of LOCAL_GUARD_PATTERNS) {
      for (const match of text.matchAll(regex)) add(kind, match.index!, match.index! + match[0].length);
    }
  }
  for (const [kind, regex] of GUARD_PATTERNS) {
    for (const match of text.matchAll(regex)) add(kind, match.index!, match.index! + match[0].length);
  }
  return spans.sort((a, b) => a.start - b.start);
}
