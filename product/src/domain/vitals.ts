// Nurse vitals by voice (B10, docs/api-contract-vitals.md). Splits dictated readings, refuses anything uncertain or
// impossible, and labels readings outside usual adult ranges for the doctor. Pure; storage is src/server/vitals-service.ts.
import { asciiDigits } from './text';

export const vitalKinds = ['bp', 'pulse', 'temperature', 'spo2', 'rr', 'weight', 'height', 'sugar'] as const;
export type VitalKind = typeof vitalKinds[number];
export type VitalFlag = 'normal' | 'high' | 'low' | 'urgent' | null;

export interface VitalReading {
  kind: VitalKind;
  value: string;
  unit: string;
  unitSaid: boolean;
  exactText: string;
  flag: VitalFlag;
  flagText: string | null;
}
export interface VitalProblem { exactText: string; kind: VitalKind | null; message: string; }
export interface VitalsParse {
  readings: VitalReading[];
  problems: VitalProblem[];
  unparsed: string[];
  rangeChecked: boolean;
  urgent: boolean;
}

// ---- Words --------------------------------------------------------------------------------------

const ALIASES: Record<VitalKind, string[]> = {
  bp: ['blood pressure', 'bp', 'बीपी', 'ब्लड प्रेशर', 'பிபி', 'ரத்த அழுத்தம்'],
  pulse: ['pulse rate', 'pulse', 'heart rate', 'hr', 'pr', 'नब्ज़', 'नब्ज', 'नाड़ी', 'नाडी', 'பல்ஸ்', 'நாடி'],
  temperature: ['temperature', 'temp', 'तापमान', 'बुखार', 'टेम्परेचर', 'வெப்பநிலை', 'டெம்பரேச்சர்'],
  spo2: ['spo2', 'sp o2', 'o2 sat', 'oxygen saturation', 'oxygen', 'saturation', 'sats', 'sat', 'ऑक्सीजन', 'ஆக்சிஜன்'],
  rr: ['respiratory rate', 'respiration rate', 'respiration', 'breathing rate', 'rr', 'सांस', 'साँस', 'சுவாசம்'],
  weight: ['weight', 'wt', 'वजन', 'वज़न', 'வெயிட்', 'எடை'],
  height: ['height', 'ht', 'लंबाई', 'ऊंचाई', 'உயரம்'],
  sugar: ['blood sugar', 'random blood sugar', 'grbs', 'rbs', 'sugar', 'glucose', 'शुगर', 'சுகர்', 'சர்க்கரை'],
};
const HEDGES = ['about', 'around', 'approximately', 'approx', 'roughly', 'maybe', 'perhaps', 'probably', 'nearly', 'almost',
  'or so', 'something like', 'लगभग', 'करीब', 'शायद', 'तकरीबन', 'சுமார்', 'கிட்டத்தட்ட', 'இருக்கலாம்'];

const UNITS: Record<VitalKind, string> = { bp: 'mmHg', pulse: '/min', temperature: '°F', spo2: '%', rr: '/min', weight: 'kg', height: 'cm', sugar: 'mg/dL' };
const UNIT_WORDS: Partial<Record<VitalKind, RegExp>> = {
  bp: /\bmm\s*hg\b|\bmmhg\b/i,
  pulse: /\b(per minute|\/\s*min|bpm|beats)\b/i,
  spo2: /%|\bpercent\b/i,
  rr: /\b(per minute|\/\s*min|breaths)\b/i,
  weight: /\b(kg|kgs|kilo|kilos|kilograms?)\b|किलो|கிலோ/i,
  height: /\b(cm|cms|centimet(er|re)s?)\b|सेमी|செ\.?மீ/i,
  sugar: /\bmg\s*\/?\s*dl\b|\bmg\b/i,
};
const PLAUSIBLE: Record<Exclude<VitalKind, 'bp' | 'temperature'>, [number, number]> = {
  pulse: [20, 250], spo2: [50, 100], rr: [4, 60], weight: [1, 300], height: [30, 250], sugar: [20, 700],
};
const NAMES: Record<VitalKind, string> = {
  bp: 'blood pressure', pulse: 'pulse', temperature: 'temperature', spo2: 'oxygen saturation', rr: 'breathing rate',
  weight: 'weight', height: 'height', sugar: 'blood sugar',
};

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const LETTER = '\\p{L}\\p{M}';
const aliasList = vitalKinds.flatMap(kind => ALIASES[kind].map(alias => ({ kind, alias })))
  .sort((a, b) => b.alias.length - a.alias.length);
const ALIAS_PATTERN = new RegExp(`(?<![${LETTER}\\p{N}])(${aliasList.map(item => escape(item.alias)).join('|')})(?![${LETTER}])`, 'giu');
const HEDGE_PATTERN = new RegExp(`(?<![${LETTER}])(${HEDGES.map(escape).join('|')})(?![${LETTER}])`, 'iu');

// ---- Ranges (usual adult ranges; labels for the doctor, never a diagnosis) ----------------------

const NOT_DIAGNOSIS = 'For the doctor; not a diagnosis.';

function flagFor(kind: VitalKind, value: string, unit: string): { flag: VitalFlag; flagText: string | null } {
  const label = (flag: Exclude<VitalFlag, null>, normal: string) => ({
    flag,
    flagText: flag === 'normal' ? `Within the usual adult range (${normal}).`
      : flag === 'urgent' ? `Far outside the usual adult range (${normal}): tell the doctor now. ${NOT_DIAGNOSIS}`
      : `${flag === 'high' ? 'Above' : 'Below'} the usual adult range (${normal}). ${NOT_DIAGNOSIS}`,
  });
  if (kind === 'bp') {
    const [top, bottom] = value.split('/').map(Number);
    const normal = 'under 140/90, top at least 90';
    if (top >= 180 || bottom >= 120 || top < 80) return label('urgent', normal);
    if (top >= 140 || bottom >= 90) return label('high', normal);
    return label(top < 90 ? 'low' : 'normal', normal);
  }
  const n = Number(value);
  if (kind === 'temperature') {
    const f = unit === '°C' ? n * 9 / 5 + 32 : n;
    const normal = unit === '°C' ? '35 to under 38 °C' : '95 to under 100.4 °F';
    if (f >= 104 || f < 95) return label('urgent', normal);
    return label(f >= 100.4 ? 'high' : 'normal', normal);
  }
  const ranges: Partial<Record<VitalKind, { normal: [number, number]; urgentBelow: number; urgentAbove: number; text: string }>> = {
    pulse: { normal: [60, 100], urgentBelow: 40, urgentAbove: 130, text: '60 to 100 a minute' },
    spo2: { normal: [95, 100], urgentBelow: 90, urgentAbove: 101, text: '95 to 100%' },
    rr: { normal: [12, 20], urgentBelow: 8, urgentAbove: 30, text: '12 to 20 a minute' },
    sugar: { normal: [70, 200], urgentBelow: 54, urgentAbove: 400, text: '70 to 200 mg/dL, random' },
  };
  const range = ranges[kind];
  if (!range) return { flag: null, flagText: null };
  if (n < range.urgentBelow || n > range.urgentAbove) return label('urgent', range.text);
  if (n < range.normal[0]) return label('low', range.text);
  if (n > range.normal[1]) return label('high', range.text);
  return label('normal', range.text);
}

/** Usual adult ranges apply only at a known age of 18 or over. */
export const rangesApply = (age: number | null) => age !== null && Number.isFinite(age) && age >= 18;

// ---- Parsing ------------------------------------------------------------------------------------

type Parsed = { reading: Omit<VitalReading, 'exactText' | 'flag' | 'flagText'> } | { problem: string };

function readValue(kind: VitalKind, rest: string): Parsed {
  const text = asciiDigits(rest);
  if (HEDGE_PATTERN.test(text)) {
    const hedge = HEDGE_PATTERN.exec(text)![1];
    return { problem: `Say the exact ${NAMES[kind]}, without "${hedge}".` };
  }
  const unitSaid = Boolean(UNIT_WORDS[kind]?.test(text));
  if (kind === 'bp') {
    const pairs = [...text.matchAll(/(\d{2,3})\s*(?:\/|[x×]|\bby\b|\bover\b|\bupon\b|\bon\b|बाय|ஓவர்)\s*(\d{2,3})/giu)];
    const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
    if (pairs.length !== 1 || numbers.length !== 2) return { problem: 'Say the blood pressure as two numbers, like "130 by 80".' };
    const [top, bottom] = [Number(pairs[0][1]), Number(pairs[0][2])];
    if (top < 50 || top > 300 || bottom < 20 || bottom > 200 || top <= bottom) {
      return { problem: `${top}/${bottom} is not a possible blood pressure; check it and say it again.` };
    }
    return { reading: { kind, value: `${top}/${bottom}`, unit: UNITS.bp, unitSaid } };
  }
  const numbers = text.match(/\d+(?:\.\d+)?/g) ?? [];
  if (numbers.length !== 1) {
    return { problem: numbers.length ? `Say one number for the ${NAMES[kind]}.` : `No number was heard for the ${NAMES[kind]}.` };
  }
  const n = Number(numbers[0]);
  if (kind === 'temperature') {
    const celsius = /°\s*c\b|\bc\b|\bcelsius\b|\bcentigrade\b|सेल्सियस|செல்சியஸ்/i.test(text);
    const fahrenheit = /°\s*f\b|\bf\b|\bfahrenheit\b|फ़ारेनहाइट|फारेनहाइट|ஃபாரன்ஹீட்/i.test(text);
    if (celsius && fahrenheit) return { problem: 'Say the temperature in one unit.' };
    const unit = celsius ? '°C' : fahrenheit ? '°F' : n >= 90 && n <= 110 ? '°F' : n >= 32 && n <= 43 ? '°C' : null;
    const possible = unit === '°F' ? n >= 90 && n <= 110 : unit === '°C' ? n >= 32 && n <= 43 : false;
    if (!unit || !possible) return { problem: `${numbers[0]} is not a possible temperature; check it and say it again.` };
    return { reading: { kind, value: numbers[0], unit, unitSaid: celsius || fahrenheit } };
  }
  const [min, max] = PLAUSIBLE[kind];
  const wholeOnly = kind !== 'weight';
  if (n < min || n > max || (wholeOnly && !Number.isInteger(n))) {
    return { problem: `${numbers[0]} is not a possible ${NAMES[kind]}; check it and say it again.` };
  }
  return { reading: { kind, value: numbers[0], unit: UNITS[kind], unitSaid } };
}

const stripEdges = (text: string) => text.replace(/^[\s,;:.।-]+/u, '').replace(/[\s,;:.।-]+$/u, '');
/** A reading's own words, without the separators and "and" that join it to the next one. */
const trimSeparators = (text: string) => stripEdges(stripEdges(text).replace(/\s+(and|और|மற்றும்)$/iu, ''));

/** Splits dictated vitals into readings. Each reading runs from its name to the next reading's name. */
export function parseVitals(exactText: string, age: number | null): VitalsParse {
  const text = exactText.normalize('NFC');
  const matches = [...text.matchAll(ALIAS_PATTERN)].map(match => ({
    index: match.index!, end: match.index! + match[0].length,
    kind: aliasList.find(item => item.alias.toLowerCase() === match[0].toLowerCase())!.kind,
  }));
  const unparsed: string[] = [];
  const lead = trimSeparators(text.slice(0, matches[0]?.index ?? text.length));
  if (lead) unparsed.push(lead);

  const found: { kind: VitalKind; exactText: string; parsed: Parsed }[] = matches.map((match, index) => {
    const segment = text.slice(match.index, matches[index + 1]?.index ?? text.length);
    return { kind: match.kind, exactText: trimSeparators(segment), parsed: readValue(match.kind, text.slice(match.end, matches[index + 1]?.index ?? text.length)) };
  });
  const counts = new Map<VitalKind, number>();
  for (const item of found) counts.set(item.kind, (counts.get(item.kind) ?? 0) + 1);

  const adult = rangesApply(age);
  const readings: VitalReading[] = [];
  const problems: VitalProblem[] = [];
  for (const item of found) {
    if ((counts.get(item.kind) ?? 0) > 1) {
      problems.push({ exactText: item.exactText, kind: item.kind, message: `The ${NAMES[item.kind]} was said more than once; say it once.` });
    } else if ('problem' in item.parsed) {
      problems.push({ exactText: item.exactText, kind: item.kind, message: item.parsed.problem });
    } else {
      const { reading } = item.parsed;
      const flags = adult ? flagFor(reading.kind, reading.value, reading.unit) : { flag: null, flagText: null };
      readings.push({ ...reading, exactText: item.exactText, ...flags });
    }
  }
  readings.sort((a, b) => vitalKinds.indexOf(a.kind) - vitalKinds.indexOf(b.kind));
  return { readings, problems, unparsed, rangeChecked: adult, urgent: readings.some(reading => reading.flag === 'urgent') };
}

/** What a saved record must match: kind, value and unit of each reading, in order. */
export const readingKey = (readings: { kind: string; value: string; unit: string }[]) =>
  JSON.stringify(readings.map(reading => [reading.kind, reading.value, reading.unit]));
