// Hospital content (B13, docs/api-contract-content.md): hospital details, rooms with directions, departments
// and the Ask answers. Pure shape checks, validation, review-status rules and lookups; storage and versioning
// live in src/server/content-store.ts.
import { languageCodes, type LanguageCode } from './languages';
import { normalizeText, tokens } from './text';

export const contentKinds = ['hospital', 'departments', 'rooms', 'answers', 'schemes'] as const;
export type ContentKind = typeof contentKinds[number];

export interface LocalEntry { text: string; status: 'draft' | 'reviewed'; reviewedBy: string | null; }
/** One entry per offered language; null = not written yet. English is required to publish. */
export type LocalText = Partial<Record<LanguageCode, LocalEntry | null>>;
export type LocalList = Partial<Record<LanguageCode, string[]>>;

export interface HospitalDetails {
  name: LocalText; address: LocalText; helpDesk: LocalText; emergencyEntrance: LocalText; openingHours: LocalText;
  phone?: string;
}
/** What a room is for, so the hospital guide (B4) can send a patient there. */
export const roomServices = ['lab', 'xray', 'scan', 'ecg', 'pharmacy'] as const;
export type RoomService = typeof roomServices[number];
export interface Room { id: string; name: LocalText; floor: string; directions: LocalText; services?: RoomService[]; }
export interface Department {
  code: string; name: LocalText; roomId: string; avgMinutesPerPatient: number; doctorsOnDuty: number;
  keywords: LocalList; ageRule: { maxAge: number } | { minAge: number } | null; fallback: boolean;
}
export interface HospitalAnswerEntry { id: string; questions: LocalList; answer: LocalText; roomId?: string; }

/** Scheme help (B8, docs/api-contract-schemes.md): the hospital's own list, each with its official source. */
export const schemeQuestions = ['ayushmanCard', 'rationCard', 'age70'] as const;
export type SchemeQuestion = typeof schemeQuestions[number];
export const visitTypes = ['opd', 'admission'] as const;
export type VisitType = typeof visitTypes[number];
export interface Scheme {
  id: string; name: LocalText; summary: LocalText; documents: LocalText;
  appliesTo: VisitType[];
  match: { anyOf: { question: SchemeQuestion; is: 'yes' | 'no' }[] };
  states: string[];
  source: { title: string; url: string };
  lastCheckedOn: string;
}

export interface ContentData {
  hospital: HospitalDetails;
  rooms: Room[];
  departments: Department[];
  answers: HospitalAnswerEntry[];
  schemes: Scheme[];
}

export interface Issue { path: string; message: string; }
export interface Validation { errors: Issue[]; warnings: Issue[]; }

// ---- Shape (malformed data is refused even as a draft) ----------------------------------------

export class ContentShapeError extends Error {
  constructor(readonly path: string, message: string) { super(`${path}: ${message}`); this.name = 'ContentShapeError'; }
}

const isObject = (value: unknown): value is Record<string, unknown> => Boolean(value) && typeof value === 'object' && !Array.isArray(value);
const LIST_KINDS: Record<Exclude<ContentKind, 'hospital'>, readonly string[]> = {
  rooms: ['id', 'name', 'floor', 'directions', 'services'],
  departments: ['code', 'name', 'roomId', 'avgMinutesPerPatient', 'doctorsOnDuty', 'keywords', 'ageRule', 'fallback'],
  answers: ['id', 'questions', 'answer', 'roomId'],
  schemes: ['id', 'name', 'summary', 'documents', 'appliesTo', 'match', 'states', 'source', 'lastCheckedOn'],
};
const HOSPITAL_FIELDS = ['name', 'address', 'helpDesk', 'emergencyEntrance', 'openingHours', 'phone'];
const TEXT_FIELDS: Record<ContentKind, string[]> = {
  hospital: ['name', 'address', 'helpDesk', 'emergencyEntrance', 'openingHours'],
  rooms: ['name', 'directions'], departments: ['name'], answers: ['answer'], schemes: ['name', 'summary', 'documents'],
};
const LIST_FIELDS: Record<ContentKind, string[]> = { hospital: [], rooms: [], departments: ['keywords'], answers: ['questions'], schemes: [] };

function shapeText(value: unknown, path: string): void {
  if (!isObject(value)) throw new ContentShapeError(path, 'expected text per language');
  for (const [code, entry] of Object.entries(value)) {
    if (!(languageCodes as readonly string[]).includes(code)) throw new ContentShapeError(`${path}.${code}`, 'unsupported language');
    if (entry === null) continue;
    if (!isObject(entry) || typeof entry.text !== 'string' || (entry.status !== 'draft' && entry.status !== 'reviewed')
      || !(entry.reviewedBy === null || entry.reviewedBy === undefined || typeof entry.reviewedBy === 'string')) {
      throw new ContentShapeError(`${path}.${code}`, 'expected { text, status: draft|reviewed, reviewedBy }');
    }
  }
}

function shapeList(value: unknown, path: string): void {
  if (!isObject(value)) throw new ContentShapeError(path, 'expected a list per language');
  for (const [code, list] of Object.entries(value)) {
    if (!(languageCodes as readonly string[]).includes(code)) throw new ContentShapeError(`${path}.${code}`, 'unsupported language');
    if (!Array.isArray(list) || !list.every(item => typeof item === 'string')) throw new ContentShapeError(`${path}.${code}`, 'expected a list of text');
  }
}

/** Refuses wrong types and unknown fields; everything else is saved and reported by validate(). */
export function checkShape(kind: ContentKind, data: unknown): void {
  const record = (item: unknown, allowed: readonly string[], path: string) => {
    if (!isObject(item)) throw new ContentShapeError(path, 'expected an object');
    for (const key of Object.keys(item)) if (!allowed.includes(key)) throw new ContentShapeError(`${path}.${key}`, 'unknown field');
    for (const field of TEXT_FIELDS[kind]) if (item[field] !== undefined) shapeText(item[field], path ? `${path}.${field}` : field);
    for (const field of LIST_FIELDS[kind]) if (item[field] !== undefined) shapeList(item[field], path ? `${path}.${field}` : field);
    if (kind === 'rooms' && item.services !== undefined
      && (!Array.isArray(item.services) || !item.services.every(service => (roomServices as readonly unknown[]).includes(service)))) {
      throw new ContentShapeError(`${path}.services`, `expected a list of ${roomServices.join(', ')}`);
    }
    if (kind === 'schemes') {
      const strings = (value: unknown) => Array.isArray(value) && value.every(entry => typeof entry === 'string');
      if (item.appliesTo !== undefined && !strings(item.appliesTo)) throw new ContentShapeError(`${path}.appliesTo`, 'expected a list');
      if (item.states !== undefined && !strings(item.states)) throw new ContentShapeError(`${path}.states`, 'expected a list of state codes');
      const match = item.match as Record<string, unknown> | undefined;
      if (match !== undefined && (!isObject(match) || Object.keys(match).some(key => key !== 'anyOf') || !Array.isArray(match.anyOf)
        || !match.anyOf.every(rule => isObject(rule) && Object.keys(rule).every(key => key === 'question' || key === 'is')))) {
        throw new ContentShapeError(`${path}.match`, 'expected { anyOf: [ { question, is } ] }');
      }
      const source = item.source as Record<string, unknown> | undefined;
      if (source !== undefined && (!isObject(source) || Object.keys(source).some(key => key !== 'title' && key !== 'url'))) {
        throw new ContentShapeError(`${path}.source`, 'expected { title, url }');
      }
    }
  };
  if (kind === 'hospital') { record(data, HOSPITAL_FIELDS, ''); return; }
  if (!Array.isArray(data) || data.length > 300) throw new ContentShapeError(kind, 'expected a list of up to 300 entries');
  data.forEach((item, index) => record(item, LIST_KINDS[kind], String(index)));
}

// ---- Validation (errors block publishing; warnings do not) -----------------------------------

const ID = /^[a-z0-9-]{2,40}$/;
const CODE = /^[A-Z]{2,4}$/;
const CLINICAL = /\b(dose|doses|tablets?|capsules?|mg|syrup|prescription|diagnos\w*|treatment|take \w+ (once|twice|daily))\b/i;

function checkText(value: unknown, path: string, max: number, issues: Validation): void {
  const text = value as LocalText | undefined;
  const english = text?.en;
  if (!english || !english.text.trim()) issues.errors.push({ path: `${path}.en.text`, message: 'English text is required.' });
  for (const code of languageCodes) {
    const entry = text?.[code];
    if (entry && entry.text.length > max) issues.errors.push({ path: `${path}.${code}.text`, message: `At most ${max} characters.` });
    if (entry && entry.status === 'reviewed' && !entry.reviewedBy?.trim()) issues.errors.push({ path: `${path}.${code}.reviewedBy`, message: 'Say who reviewed this text.' });
    if (entry?.reviewedBy && entry.reviewedBy.length > 80) issues.errors.push({ path: `${path}.${code}.reviewedBy`, message: 'At most 80 characters.' });
    if (code !== 'en' && !entry?.text?.trim()) issues.warnings.push({ path: `${path}.${code}`, message: `No ${code} text: these patients see English.` });
  }
}

function checkList(value: unknown, path: string, issues: Validation, needEnglish: boolean): void {
  const list = (value ?? {}) as LocalList;
  if (needEnglish && !list.en?.some(item => item.trim())) issues.errors.push({ path: `${path}.en`, message: 'At least one English entry is required.' });
  for (const code of languageCodes) {
    const items = list[code] ?? [];
    if (items.length > 50) issues.errors.push({ path: `${path}.${code}`, message: 'At most 50 entries.' });
    items.forEach((item, index) => {
      if (!item.trim() || item.length > 60) issues.errors.push({ path: `${path}.${code}.${index}`, message: 'Each entry is 1 to 60 characters.' });
    });
  }
}

function integerIn(value: unknown, min: number, max: number): boolean {
  return Number.isInteger(value) && (value as number) >= min && (value as number) <= max;
}

const STATE_CODE = /^[A-Z]{2}$/;
const PROMISE = /\b(eligible|eligibility guaranteed|approved|guaranteed|assured)\b/i;
const SCHEME_STALE_DAYS = 90;

function validateScheme(item: Record<string, unknown>, index: number, issues: Validation, now: Date): void {
  const at = (field: string) => `${index}.${field}`;
  if (typeof item.id !== 'string' || !ID.test(item.id)) issues.errors.push({ path: at('id'), message: 'Use 2 to 40 lower-case letters, digits or dashes.' });
  checkText(item.name, at('name'), 120, issues);
  checkText(item.summary, at('summary'), 600, issues);
  checkText(item.documents, at('documents'), 300, issues);
  const applies = (item.appliesTo ?? []) as unknown[];
  if (!applies.every(value => (visitTypes as readonly unknown[]).includes(value)) || new Set(applies).size !== applies.length) {
    issues.errors.push({ path: at('appliesTo'), message: 'Choose opd and/or admission (none = both).' });
  }
  const rules = ((item.match as { anyOf?: unknown[] } | undefined)?.anyOf ?? []) as Record<string, unknown>[];
  if (!rules.length) issues.errors.push({ path: at('match'), message: 'Add at least one answer that makes this scheme worth checking.' });
  rules.forEach((rule, ruleIndex) => {
    if (!(schemeQuestions as readonly unknown[]).includes(rule.question) || (rule.is !== 'yes' && rule.is !== 'no')) {
      issues.errors.push({ path: `${at('match')}.anyOf.${ruleIndex}`, message: `question is one of ${schemeQuestions.join(', ')}; is is yes or no.` });
    }
  });
  const states = (item.states ?? []) as unknown[];
  if (!states.every(state => typeof state === 'string' && STATE_CODE.test(state))) issues.errors.push({ path: at('states'), message: 'Two-letter state codes, like OD or TN (none = all states).' });
  const source = item.source as { title?: unknown; url?: unknown } | undefined;
  if (typeof source?.title !== 'string' || !source.title.trim() || source.title.length > 120) issues.errors.push({ path: at('source.title'), message: 'Name the official source (1 to 120 characters).' });
  let url: URL | null = null;
  try { url = typeof source?.url === 'string' ? new URL(source.url) : null; } catch { url = null; }
  if (!url || url.protocol !== 'https:') issues.errors.push({ path: at('source.url'), message: 'Link the official source with an https:// address.' });
  const checked = typeof item.lastCheckedOn === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(item.lastCheckedOn) ? Date.parse(`${item.lastCheckedOn}T00:00:00Z`) : NaN;
  if (Number.isNaN(checked)) issues.errors.push({ path: at('lastCheckedOn'), message: 'Say when someone last checked this against the official source (YYYY-MM-DD).' });
  else if (checked > now.getTime() + 24 * 60 * 60 * 1000) issues.errors.push({ path: at('lastCheckedOn'), message: 'The last check cannot be in the future.' });
  else if (now.getTime() - checked > SCHEME_STALE_DAYS * 24 * 60 * 60 * 1000) {
    issues.warnings.push({ path: at('lastCheckedOn'), message: `Last checked more than ${SCHEME_STALE_DAYS} days ago: check the official source again.` });
  }
  for (const field of ['name', 'summary', 'documents']) {
    const text = item[field] as LocalText | undefined;
    for (const code of languageCodes) {
      if (text?.[code] && PROMISE.test(text[code]!.text)) {
        issues.warnings.push({ path: `${at(field)}.${code}.text`, message: 'Avoid promising words (eligible, approved, guaranteed): only the official portal decides.' });
      }
    }
  }
}

export function validate(kind: ContentKind, data: unknown, now = new Date()): Validation {
  const issues: Validation = { errors: [], warnings: [] };
  if (kind === 'hospital') {
    const hospital = data as Partial<HospitalDetails>;
    for (const field of TEXT_FIELDS.hospital) checkText(hospital[field as keyof HospitalDetails], field, field === 'address' ? 300 : 200, issues);
    if (hospital.phone !== undefined && (typeof hospital.phone !== 'string' || hospital.phone.length > 40)) issues.errors.push({ path: 'phone', message: 'At most 40 characters.' });
    return issues;
  }
  const list = data as Record<string, unknown>[];
  if (!list.length && kind !== 'answers' && kind !== 'schemes') issues.errors.push({ path: '', message: `At least one ${kind === 'rooms' ? 'room' : 'department'} is required.` });
  const seen = new Set<string>();
  list.forEach((item, index) => {
    const key = String(kind === 'departments' ? item.code : item.id);
    if (seen.has(key)) issues.errors.push({ path: `${index}.${kind === 'departments' ? 'code' : 'id'}`, message: `"${key}" is used twice.` });
    seen.add(key);
    if (kind === 'rooms') {
      if (typeof item.id !== 'string' || !ID.test(item.id)) issues.errors.push({ path: `${index}.id`, message: 'Use 2 to 40 lower-case letters, digits or dashes.' });
      if (typeof item.floor !== 'string' || !item.floor.trim() || item.floor.length > 60) issues.errors.push({ path: `${index}.floor`, message: 'Floor is 1 to 60 characters.' });
      checkText(item.name, `${index}.name`, 80, issues);
      checkText(item.directions, `${index}.directions`, 400, issues);
    } else if (kind === 'departments') {
      if (typeof item.code !== 'string' || !CODE.test(item.code)) issues.errors.push({ path: `${index}.code`, message: 'Use 2 to 4 capital letters, like GM.' });
      if (typeof item.roomId !== 'string' || !ID.test(item.roomId)) issues.errors.push({ path: `${index}.roomId`, message: 'Choose a room.' });
      if (!integerIn(item.avgMinutesPerPatient, 1, 120)) issues.errors.push({ path: `${index}.avgMinutesPerPatient`, message: 'A whole number of minutes from 1 to 120.' });
      if (!integerIn(item.doctorsOnDuty, 0, 50)) issues.errors.push({ path: `${index}.doctorsOnDuty`, message: 'A whole number from 0 to 50.' });
      const rule = item.ageRule as Record<string, unknown> | null | undefined;
      if (rule !== null && rule !== undefined) {
        const keys = Object.keys(rule);
        if (keys.length !== 1 || !['maxAge', 'minAge'].includes(keys[0]) || !integerIn(rule[keys[0]], 0, 120)) {
          issues.errors.push({ path: `${index}.ageRule`, message: 'Use { maxAge } or { minAge } with an age from 0 to 120, or none.' });
        }
      }
      if (typeof item.fallback !== 'boolean') issues.errors.push({ path: `${index}.fallback`, message: 'Fallback is true or false.' });
      checkText(item.name, `${index}.name`, 80, issues);
      checkList(item.keywords, `${index}.keywords`, issues, item.fallback !== true && !rule);
    } else if (kind === 'schemes') {
      validateScheme(item, index, issues, now);
    } else {
      if (typeof item.id !== 'string' || !ID.test(item.id)) issues.errors.push({ path: `${index}.id`, message: 'Use 2 to 40 lower-case letters, digits or dashes.' });
      if (item.roomId !== undefined && (typeof item.roomId !== 'string' || !ID.test(item.roomId))) issues.errors.push({ path: `${index}.roomId`, message: 'Choose a room, or none.' });
      checkList(item.questions, `${index}.questions`, issues, true);
      checkText(item.answer, `${index}.answer`, 600, issues);
      const answer = item.answer as LocalText | undefined;
      for (const code of languageCodes) {
        if (answer?.[code] && CLINICAL.test(answer[code]!.text)) {
          issues.warnings.push({ path: `${index}.answer.${code}.text`, message: 'This looks like medical advice. Hospital answers must stay non-clinical; medicine questions belong to the doctor.' });
        }
      }
    }
  });
  if (kind === 'rooms') {
    const holder = new Map<string, string>();
    list.forEach((item, index) => {
      for (const service of new Set((item.services as string[] | undefined) ?? [])) {
        const other = holder.get(service);
        if (other !== undefined) issues.errors.push({ path: `${index}.services`, message: `${service} is already on room "${other}"; a service belongs to one room.` });
        else holder.set(service, String(item.id));
      }
    });
    for (const service of ['lab', 'pharmacy']) {
      if (!holder.has(service)) issues.warnings.push({ path: '', message: `No room is marked ${service}: the guide will send patients to the help desk for it.` });
    }
  }
  if (kind === 'departments' && list.filter(item => item.fallback === true).length !== 1) {
    issues.errors.push({ path: '', message: 'Exactly one department must be the fallback (where a visit goes when nothing matches).' });
  }
  return issues;
}

/** Rooms that the content refers to but that are not in `roomIds` (publish rooms first). */
export function missingRooms(kind: ContentKind, data: unknown, roomIds: string[]): string[] {
  if (kind !== 'departments' && kind !== 'answers') return [];
  const wanted = (data as { roomId?: unknown }[]).map(item => item.roomId).filter((id): id is string => typeof id === 'string');
  return [...new Set(wanted.filter(id => !roomIds.includes(id)))];
}

/** A changed text loses its review: the new words were never checked by a fluent reader. */
export function resetChangedReviews<T>(kind: ContentKind, next: T, previous: unknown): T {
  const reset = (value: unknown, before: unknown) => {
    const text = value as LocalText | undefined;
    const old = before as LocalText | undefined;
    if (!text) return;
    for (const code of languageCodes) {
      const entry = text[code];
      if (entry && entry.text !== old?.[code]?.text) text[code] = { text: entry.text, status: 'draft', reviewedBy: null };
      else if (entry) text[code] = { text: entry.text, status: entry.status, reviewedBy: entry.reviewedBy ?? null };
    }
  };
  const copy = structuredClone(next);
  if (kind === 'hospital') {
    for (const field of TEXT_FIELDS.hospital) reset((copy as Record<string, unknown>)[field], (previous as Record<string, unknown> | undefined)?.[field]);
    return copy;
  }
  const before = Array.isArray(previous) ? previous as Record<string, unknown>[] : [];
  const keyOf = (item: Record<string, unknown>) => String(kind === 'departments' ? item.code : item.id);
  for (const item of copy as Record<string, unknown>[]) {
    const match = before.find(old => keyOf(old) === keyOf(item));
    for (const field of TEXT_FIELDS[kind]) reset(item[field], match?.[field]);
  }
  return copy;
}

// ---- Use ------------------------------------------------------------------------------------

/** Text for `language` (reviewed, or draft with the badge), else English. */
export function localized(value: LocalText, language: LanguageCode): { text: string; language: LanguageCode; draft: boolean } {
  const entry = value[language];
  if (entry?.text.trim()) return { text: entry.text, language, draft: entry.status === 'draft' };
  const english = value.en!;
  return { text: english.text, language: 'en', draft: english.status === 'draft' };
}

const listFor = (list: LocalList, language: LanguageCode): string[] => [...new Set([...(list[language] ?? []), ...(list.en ?? [])])];

/**
 * `padded` is the normalised sentence with a space at each end. A phrase of 4+ characters matches at a word start
 * (so "rash" finds "rashes" and Tamil endings still match); a shorter one only as a whole word ("ear" never finds "early").
 */
export function hasPhrase(padded: string, phrase: string): boolean {
  const normal = normalizeText(phrase);
  if (!normal) return false;
  return [...normal].length >= 4 ? padded.includes(` ${normal}`) : padded.includes(` ${normal} `);
}

/** Routing (replaces departmentFor): an age rule first, then complaint words in the visit language and English, then the fallback. */
export function routeDepartment(departments: Department[], problem: string, age: number, language: LanguageCode = 'en'): Department {
  const byAge = departments.find(department => department.ageRule && (
    'maxAge' in department.ageRule ? age <= department.ageRule.maxAge : age >= department.ageRule.minAge));
  if (byAge) return byAge;
  const words = ` ${normalizeText(problem)} `;
  const matched = departments.filter(department => !department.fallback
    && listFor(department.keywords, language).some(keyword => hasPhrase(words, keyword)));
  if (matched.length === 1) return matched[0];
  return departments.find(department => department.fallback)!;
}

const CLINICAL_QUESTION = /\b(dose|take|tablet|medicine side effect|prescription|diagnos|treat|eligible|approved)\b/i;

export type AnswerResult = { kind: 'found'; entry: HospitalAnswerEntry } | { kind: 'unknown' };

/** An answer only when exactly one entry's question phrases appear; clinical questions always go to staff. */
export function answerFromContent(answers: HospitalAnswerEntry[], question: string, language: LanguageCode): AnswerResult {
  if (!question.trim() || question.length > 300 || CLINICAL_QUESTION.test(question)) return { kind: 'unknown' };
  const words = ` ${tokens(question).join(' ')} `;
  const matches = answers.filter(entry => listFor(entry.questions, language).some(phrase => hasPhrase(words, phrase)));
  return matches.length === 1 ? { kind: 'found', entry: matches[0] } : { kind: 'unknown' };
}

/** What Ask says when it has no answer, before the help desk's location. Hindi and Tamil await a fluent reviewer. */
const NO_ANSWER: Record<LanguageCode, LocalEntry> = {
  en: { text: 'I do not have that information. Please ask the help desk:', status: 'reviewed', reviewedBy: 'Pakka' },
  hi: { text: 'मेरे पास यह जानकारी नहीं है। कृपया सहायता डेस्क पर पूछें:', status: 'draft', reviewedBy: null },
  ta: { text: 'என்னிடம் இந்தத் தகவல் இல்லை. உதவி மேசையில் கேளுங்கள்:', status: 'draft', reviewedBy: null },
};

/** The unknown-question reply: the fixed sentence plus the published help desk location. */
export function noAnswer(helpDesk: LocalText, language: LanguageCode): { text: string; language: LanguageCode; draft: boolean } {
  const sentence = localized(NO_ANSWER, language);
  const desk = localized(helpDesk, language);
  return { text: `${sentence.text} ${desk.text}`, language: sentence.language, draft: sentence.draft || desk.draft || desk.language !== sentence.language };
}

/** C8: an estimate, never a promise; null when no doctor is on duty. */
export function waitEstimate(peopleAhead: number, department: Department): { minutes: number; basis: string } | null {
  if (department.doctorsOnDuty === 0) return null;
  const minutes = Math.ceil(peopleAhead / Math.max(department.doctorsOnDuty, 1) * department.avgMinutesPerPatient);
  const doctors = `${department.doctorsOnDuty} doctor${department.doctorsOnDuty === 1 ? '' : 's'}`;
  return { minutes, basis: `${peopleAhead} ahead · ${doctors} · about ${department.avgMinutesPerPatient} min each` };
}
