import demoContent from '../../seed/content/demo.json';
import { localized, routeDepartment, type ContentData } from './content';
import { packFor } from './language-packs';
import { findDangerPhrase } from './language';
import { durationUnits, sexValues, type DurationUnit, type LanguageCode, type LanguagePack } from './languages';
import { asciiDigits, normalizeText, tokens } from './text';

export const registrationFields = ['name', 'age', 'sex', 'mobile', 'location', 'problem', 'duration'] as const;
export type RegistrationField = typeof registrationFields[number];
export interface SpokenField {
  value: string;
  exactText: string;
  /** Language the answer was spoken in; set by the server-side turn flow. */
  language?: LanguageCode;
}
export interface RegistrationDraft {
  fields: Partial<Record<RegistrationField, SpokenField>>;
  error: string | null;
  warning: string | null;
}

export function isRegistrationField(value: unknown): value is RegistrationField {
  return typeof value === 'string' && (registrationFields as readonly string[]).includes(value);
}

/** English questions, kept for screens that have not moved to the turn API. */
export const questions: Record<RegistrationField, string> = packFor('en').questions;

export const EMERGENCY_MESSAGE = packFor('en').emergencyMessage;

/** Danger phrase in any supported language. A limited phrase check that cannot diagnose. */
export function hasDangerPhrase(exactText: string): boolean {
  return findDangerPhrase(exactText) !== null;
}

// ---- Numbers -------------------------------------------------------------------------------

interface FoundNumber { value: number; digits: string; }

/**
 * Finds numbers in a sentence: ASCII/Indian-script digits, or pack number words. A tens word
 * followed by a unit word is joined ("forty five" → 45).
 */
function findNumbers(text: string, pack: LanguagePack): FoundNumber[] {
  const words = tokens(asciiDigits(text).replace(/-/g, ' '));
  const found: FoundNumber[] = [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    if (/^\d+$/.test(word)) { found.push({ value: Number(word), digits: word }); continue; }
    const value = pack.words.numbers[word];
    if (value === undefined) continue;
    const next = pack.words.numbers[words[index + 1]];
    if (value >= 20 && value % 10 === 0 && value < 100 && next !== undefined && next > 0 && next < 10) {
      found.push({ value: value + next, digits: String(value + next) });
      index += 1;
    } else if (value === 100 && index + 1 < words.length && pack.words.numbers[words[index + 1]] !== undefined
      && pack.words.numbers[words[index + 1]] <= 20) {
      const tail = pack.words.numbers[words[index + 1]];
      found.push({ value: 100 + tail, digits: String(100 + tail) });
      index += 1;
    } else {
      found.push({ value, digits: String(value) });
    }
  }
  return found;
}

function hasHedge(text: string, pack: LanguagePack): boolean {
  const words = tokens(text);
  return pack.words.hedges.some(hedge => {
    const normal = normalizeText(hedge);
    return normal.includes(' ') ? ` ${words.join(' ')} `.includes(` ${normal} `) : words.includes(normal);
  });
}

/** Exactly one number and no uncertainty words; otherwise null (never guess). */
function singleNumber(text: string, pack: LanguagePack): number | null {
  if (hasHedge(text, pack)) return null;
  const numbers = findNumbers(text, pack);
  return numbers.length === 1 ? numbers[0].value : null;
}

/** Ten digits, spoken or typed, with no other words. */
function spokenPhone(text: string, pack: LanguagePack): string | null {
  const words = asciiDigits(text).trim().toLowerCase().split(/[\s,.-]+/).filter(Boolean);
  if (!words.length) return null;
  let digits = '';
  for (const word of words) {
    if (/^\d+$/.test(word)) { digits += word; continue; }
    const value = pack.words.numbers[word];
    if (value === undefined || value > 9) return null;
    digits += String(value);
  }
  return /^\d{10}$/.test(digits) ? digits : null;
}

function durationUnitIn(text: string, pack: LanguagePack): DurationUnit | null {
  const words = tokens(text);
  // A suffix replaces a final virama with a vowel sign (Tamil நாட்கள் → நாட்களாக, மாதம் → மாதமாக),
  // so the prefix match drops the virama first.
  const matches = durationUnits.filter(unit => pack.words.durationUnits[unit].some(unitWord => {
    const stem = unitWord.replace(/[्்]$/u, '');
    return words.some(word => word === unitWord || (stem.length >= 2 && word.startsWith(stem)));
  }));
  return matches.length === 1 ? matches[0] : null;
}

function stripName(text: string, pack: LanguagePack): string {
  let value = text.trim().replace(/[.,!?।]+$/u, '').trim();
  const lower = value.toLowerCase();
  const prefix = [...pack.words.namePrefixes].sort((a, b) => b.length - a.length)
    .find(item => lower === item || lower.startsWith(`${item} `));
  if (prefix) value = value.slice(prefix.length).trim();
  for (const suffix of pack.words.nameSuffixes) {
    if (value.toLowerCase().endsWith(` ${suffix}`)) value = value.slice(0, -suffix.length - 1).trim();
  }
  return value.replace(/[.,!?।]+$/u, '').trim();
}

// ---- Field parsing ---------------------------------------------------------------------------

/** Parses one field from the patient's words, using the session language's pack. */
export function parseField(field: RegistrationField, exactText: string, pack: LanguagePack = packFor('en')): { value?: string; error?: string } {
  const text = exactText.trim();
  if (field === 'name') {
    const value = stripName(text, pack);
    return /^[\p{L}][\p{L}\p{M} .'-]{1,78}$/u.test(value) && [...value].length >= 3
      ? { value } : { error: pack.errors.name };
  }
  if (field === 'age') {
    const age = singleNumber(text, pack);
    return age !== null && Number.isInteger(age) && age >= 0 && age <= 120
      ? { value: String(age) } : { error: pack.errors.age };
  }
  if (field === 'sex') {
    const words = tokens(text);
    const matches = sexValues.filter(sex => pack.words.sex[sex].some(word => words.includes(word)));
    return matches.length === 1 ? { value: matches[0] } : { error: pack.errors.sex };
  }
  if (field === 'mobile') {
    const digits = spokenPhone(text, pack);
    return digits ? { value: digits } : { error: pack.errors.mobile };
  }
  if (field === 'duration') {
    const count = singleNumber(text, pack);
    const unit = durationUnitIn(text, pack);
    return count !== null && count > 0 && count <= 120 && unit
      ? { value: `${count} ${unit}${count === 1 ? '' : 's'}` }
      : { error: pack.errors.duration };
  }
  return text.length >= 3 && text.length <= 200 && !/[\u0000-\u001f]/.test(text)
    ? { value: text } : { error: pack.errors[field] };
}

// ---- Draft ------------------------------------------------------------------------------------

export function emptyRegistration(): RegistrationDraft {
  return { fields: {}, error: null, warning: null };
}

export function nextQuestion(draft: RegistrationDraft): RegistrationField | null {
  if (draft.warning) return null;
  return registrationFields.find(field => !draft.fields[field]) ?? null;
}

export interface AnswerOptions {
  pack?: LanguagePack;
  /** Records the spoken language on the field (turn flow only). */
  language?: LanguageCode;
}

export function answerRegistration(draft: RegistrationDraft, field: RegistrationField, exactText: string, options: AnswerOptions = {}): RegistrationDraft {
  const pack = options.pack ?? packFor('en');
  if (hasDangerPhrase(exactText)) return { ...draft, error: null, warning: pack.emergencyMessage };
  const parsed = parseField(field, exactText, pack);
  if (!parsed.value) return { ...draft, error: parsed.error ?? pack.errors.generic, warning: null };
  const spoken: SpokenField = { value: parsed.value, exactText, ...(options.language ? { language: options.language } : {}) };
  return { fields: { ...draft.fields, [field]: spoken }, error: null, warning: null };
}

// ---- Read-back --------------------------------------------------------------------------------

function durationLabel(value: string, pack: LanguagePack): string {
  if (pack.code === 'en') return value;
  const match = /^(\d+) (day|week|month|year)s?$/.exec(value);
  return match ? `${match[1]} ${pack.words.durationLabels[match[2] as DurationUnit]}` : value;
}

function sexLabel(value: string, pack: LanguagePack): string {
  return (sexValues as readonly string[]).includes(value) ? pack.words.sexLabels[value as typeof sexValues[number]] : value;
}

function fillReadback(draft: RegistrationDraft, pack: LanguagePack, spokenDigits: boolean): string | null {
  if (nextQuestion(draft) !== null || draft.warning) return null;
  const f = draft.fields;
  const mobile = spokenDigits ? f.mobile!.value.split('').join(', ') : f.mobile!.value;
  const slots: Record<RegistrationField, string> = {
    name: f.name!.value, age: f.age!.value, sex: sexLabel(f.sex!.value, pack), mobile,
    location: f.location!.value, problem: f.problem!.value, duration: durationLabel(f.duration!.value, pack),
  };
  return pack.readbackTemplate.replace(/\{(\w+)\}/g, (whole, key: string) =>
    key in slots ? slots[key as RegistrationField] : whole);
}

export function registrationReadback(draft: RegistrationDraft, pack: LanguagePack = packFor('en')): string | null {
  return fillReadback(draft, pack, false);
}

/** Read-back for speech: the mobile number is read digit by digit. */
export function registrationSpokenReadback(draft: RegistrationDraft, pack: LanguagePack = packFor('en')): string | null {
  return fillReadback(draft, pack, true);
}

// ---- Department -------------------------------------------------------------------------------

export interface Department { code: string; name: string; room: string; reviewNeeded: boolean; }

/**
 * Routing against the shipped demo content only (kept for older callers and tests). Live registration routes
 * with the hospital's published content in src/server/registration-service.ts.
 */
export function departmentFor(problem: string, age: number): Department {
  const departments = (demoContent as unknown as ContentData).departments;
  const rooms = (demoContent as unknown as ContentData).rooms;
  const routed = routeDepartment(departments, problem, age, 'en');
  const room = rooms.find(item => item.id === routed.roomId);
  return { code: routed.code, name: localized(routed.name, 'en').text, room: room ? localized(room.name, 'en').text : routed.roomId, reviewNeeded: true };
}
