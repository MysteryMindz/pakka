// Understanding a spoken (or typed) answer for a form, as pure functions. Rules in every language; an AI proposal is
// accepted only through `supported`, which checks it against the patient's own words. Hedged answers ("I think…",
// "maybe") are never filled: the field is left empty and asked again. Pakka never guesses an allergy or a number.
import { packFor } from './language-packs';
import type { LanguageCode } from './languages';
import { parseField } from './registration';
import { asciiDigits, containsPhrase, containsWords, normalizeText, tokens } from './text';
import type { FormAnswer, FormField, FormFieldKind, FormSection, Localized } from './forms';

type Words = Record<LanguageCode, string[]>;

export const relationships = ['wife', 'husband', 'son', 'daughter', 'mother', 'father', 'brother', 'sister', 'relative', 'friend'] as const;
export type Relationship = typeof relationships[number];

const relationshipWords: Record<Relationship, Words> = {
  wife: { en: ['wife'], hi: ['पत्नी', 'बीवी', 'घरवाली', 'patni', 'biwi'], ta: ['மனைவி', 'manaivi'] },
  husband: { en: ['husband'], hi: ['पति', 'घरवाला', 'pati'], ta: ['கணவர்', 'கணவன்', 'kanavar'] },
  son: { en: ['son'], hi: ['बेटा', 'बेटे', 'पुत्र', 'beta'], ta: ['மகன்', 'magan'] },
  daughter: { en: ['daughter'], hi: ['बेटी', 'पुत्री', 'beti'], ta: ['மகள்', 'magal'] },
  mother: { en: ['mother', 'mom', 'mum'], hi: ['माँ', 'मां', 'माता', 'maa'], ta: ['அம்மா', 'தாய்', 'amma'] },
  father: { en: ['father', 'dad'], hi: ['पिता', 'पापा', 'pita', 'papa'], ta: ['அப்பா', 'தந்தை', 'appa'] },
  brother: { en: ['brother'], hi: ['भाई', 'bhai'], ta: ['அண்ணன்', 'தம்பி', 'சகோதரர்', 'anna', 'thambi'] },
  sister: { en: ['sister'], hi: ['बहन', 'दीदी', 'behen'], ta: ['அக்கா', 'தங்கை', 'சகோதரி', 'akka', 'thangai'] },
  relative: { en: ['relative', 'cousin', 'uncle', 'aunt', 'nephew', 'niece'], hi: ['रिश्तेदार', 'चाचा', 'मामा', 'चाची', 'मामी'], ta: ['உறவினர்', 'மாமா', 'சித்தப்பா', 'அத்தை'] },
  friend: { en: ['friend', 'neighbour', 'neighbor'], hi: ['दोस्त', 'मित्र', 'पड़ोसी', 'dost'], ta: ['நண்பர்', 'நண்பன்', 'அண்டை வீட்டுக்காரர்'] },
};

export const relationshipLabels: Record<Relationship, Localized> = {
  wife: { en: 'Wife', hi: 'पत्नी', ta: 'மனைவி' },
  husband: { en: 'Husband', hi: 'पति', ta: 'கணவர்' },
  son: { en: 'Son', hi: 'बेटा', ta: 'மகன்' },
  daughter: { en: 'Daughter', hi: 'बेटी', ta: 'மகள்' },
  mother: { en: 'Mother', hi: 'माँ', ta: 'அம்மா' },
  father: { en: 'Father', hi: 'पिता', ta: 'அப்பா' },
  brother: { en: 'Brother', hi: 'भाई', ta: 'சகோதரர்' },
  sister: { en: 'Sister', hi: 'बहन', ta: 'சகோதரி' },
  relative: { en: 'Other relative', hi: 'अन्य रिश्तेदार', ta: 'பிற உறவினர்' },
  friend: { en: 'Friend or neighbour', hi: 'दोस्त या पड़ोसी', ta: 'நண்பர் அல்லது அண்டை வீட்டுக்காரர்' },
};

const unknownWords: Words = {
  en: ["i don't know", 'i do not know', "don't know", 'dont know', "don't remember", 'do not remember', 'no idea', 'not known'],
  hi: ['पता नहीं', 'नहीं पता', 'मालूम नहीं', 'नहीं मालूम', 'याद नहीं', 'pata nahi', 'pata nahin', 'malum nahi'],
  ta: ['தெரியாது', 'தெரியலை', 'தெரியல', 'தெரியவில்லை', 'ஞாபகம் இல்லை', 'theriyathu', 'theriyala'],
};
// On top of each language pack's hedges ("maybe", "or", "शायद", "அல்லது").
const extraHedges: Words = {
  en: ['i think', 'not sure', 'i guess', 'might', 'may be', 'i believe', 'or something', 'something like', 'kind of'],
  hi: ['लगता', 'पक्का नहीं', 'शायद', 'कुछ ऐसा', 'lagta'],
  ta: ['நினைக்கிறேன்', 'சரியாகத் தெரியவில்லை', 'இருக்கலாம்', 'ஏதோ'],
};
const negationWords: Words = {
  en: ['no', 'none', 'nothing', 'not', "don't", 'dont', 'do not', 'never', "i'm not", 'nil'],
  hi: ['नहीं', 'कोई नहीं', 'कुछ नहीं', 'ना', 'nahi', 'nahin'],
  ta: ['இல்லை', 'கிடையாது', 'எதுவும் இல்லை', 'illai', 'illa'],
};
const medicineCues: Words = {
  en: ['take', 'taking', 'takes', 'tablet', 'tablets', 'medicine', 'medicines', 'medication', 'medications', "i'm on", 'i am on', 'insulin'],
  hi: ['दवा', 'दवाई', 'दवाइयाँ', 'गोली', 'लेता', 'लेती', 'लेते', 'खाता', 'खाती', 'dawa', 'dawai'],
  ta: ['மருந்து', 'மாத்திரை', 'சாப்பிடு', 'எடுத்து', 'marunthu'],
};
const allergyCues: Words = {
  en: ['allergic', 'allergy', 'allergies'],
  hi: ['एलर्जी', 'allergy'],
  ta: ['ஒவ்வாமை', 'அலர்ஜி', 'allergy'],
};
const yearWords: Words = { en: ['years', 'year', 'yrs', 'yr'], hi: ['साल', 'वर्ष', 'saal', 'sal'], ta: ['வயது', 'வருடம்', 'vayasu'] };
const ageCues: Words = { en: ['age', 'aged'], hi: ['उम्र', 'आयु', 'umar', 'umr'], ta: ['வயது', 'vayasu'] };
const kinNamePrefixes: Words = {
  en: ['his name is', 'her name is', 'their name is', 'name is', 'called'],
  hi: ['उसका नाम', 'उसकी नाम', 'उनका नाम', 'नाम'],
  ta: ['அவர் பெயர்', 'அவன் பெயர்', 'அவள் பெயர்', 'பெயர்'],
};
// Words that end a name when reading one out of a sentence.
const nameStops: Words = {
  en: ['his', 'her', 'their', 'number', 'phone', 'mobile', 'is', 'and', 'he', 'she', 'the', 'who', 'whose', 'name', 'i', "i'm", 'am', 'my', 'age', 'aged', 'years', 'year', 'contact', 'call', 'male', 'female', 'man', 'woman'],
  hi: ['उसका', 'उसकी', 'उनका', 'उनकी', 'का', 'की', 'के', 'नंबर', 'नम्बर', 'फ़ोन', 'फोन', 'है', 'हैं', 'और', 'नाम', 'मैं', 'मेरी', 'मेरा', 'उम्र', 'साल', 'हूँ', 'हूं', 'पुरुष', 'महिला', 'औरत', 'आदमी'],
  ta: ['அவர்', 'அவருடைய', 'அவன்', 'அவள்', 'எண்', 'நம்பர்', 'போன்', 'பெயர்', 'மற்றும்', 'நான்', 'என்', 'வயது', 'ஆண்', 'பெண்'],
};
const medicineStops: Words = {
  en: ['for', 'every', 'daily', 'twice', 'once', 'thrice', 'at', 'in', 'morning', 'evening', 'night', 'since', 'because', 'from', 'i', 'but'],
  hi: [], ta: [],
};
const substanceStops: Words = {
  en: ['or', 'something', 'like', 'that', 'but', 'which', 'i', 'so', 'and', 'it', 'medicine', 'tablets', 'tablet', 'injection'],
  hi: [], ta: [],
};
const consentAgree: Words = {
  en: ['yes', 'i agree', 'agree', 'i consent', 'consent', 'okay', 'ok', 'fine', 'sure'],
  hi: ['हाँ', 'हां', 'सहमत', 'मंजूर', 'मंज़ूर', 'ठीक है', 'जी हाँ', 'haan', 'sahmat', 'manzoor'],
  ta: ['ஆமாம்', 'ஆம்', 'சம்மதம்', 'சம்மதிக்கிறேன்', 'ஒப்புக்கொள்கிறேன்', 'சரி', 'sammatham'],
};
const consentDecline: Words = {
  en: ['no', "don't agree", 'do not agree', 'disagree', 'not agree', 'refuse', "i don't", 'not okay'],
  hi: ['नहीं', 'असहमत', 'सहमत नहीं', 'मंजूर नहीं', 'मंज़ूर नहीं', 'nahi', 'nahin'],
  ta: ['இல்லை', 'சம்மதம் இல்லை', 'ஒப்புக்கொள்ளவில்லை', 'வேண்டாம்', 'illai'],
};
const consentQuestions: Words = {
  en: ['what', 'why', 'explain', 'question', 'understand', 'how'],
  hi: ['क्या मतलब', 'क्यों', 'समझाइए', 'समझ नहीं', 'सवाल', 'कैसे'],
  ta: ['ஏன்', 'என்ன', 'புரியவில்லை', 'விளக்குங்கள்', 'கேள்வி'],
};
const haveWords: Words = { en: ['i have', 'have it', 'i do', 'got it'], hi: ['है', 'हैं'], ta: ['இருக்கு', 'இருக்கிறது', 'உண்டு'] };

export const noneLabel: Localized = { en: 'None', hi: 'कोई नहीं', ta: 'எதுவும் இல்லை' };
export const notKnownLabel: Localized = { en: 'Not known', hi: 'पता नहीं', ta: 'தெரியாது' };
const yesNoLabels: Record<'yes' | 'no', Localized> = { yes: { en: 'Yes', hi: 'हाँ', ta: 'ஆம்' }, no: { en: 'No', hi: 'नहीं', ta: 'இல்லை' } };
const yearsLabel: Localized = { en: '{n} years', hi: '{n} साल', ta: '{n} வயது' };

// ---- Matching ----------------------------------------------------------------------------------

/** The language's words plus English (patients mix English words into every language). */
function wordsFor(list: Words, language: LanguageCode): string[] {
  return language === 'en' ? list.en : [...list[language], ...list.en];
}

/** Tamil words take endings ("மகனின்"), so a Tamil phrase may match at a word start; others match whole words. */
function hasPhrase(text: string, phrase: string): boolean {
  return /[஀-௿]/.test(phrase) ? containsPhrase(text, phrase) : containsWords(text, phrase);
}
const hasAny = (text: string, list: Words, language: LanguageCode) => wordsFor(list, language).some(phrase => hasPhrase(text, phrase));

export function isHedged(text: string, language: LanguageCode): boolean {
  const hedges = [...packFor(language).words.hedges, ...(language === 'en' ? [] : packFor('en').words.hedges), ...wordsFor(extraHedges, language)];
  return hedges.some(phrase => hasPhrase(text, phrase));
}
export const saysUnknown = (text: string, language: LanguageCode) => hasAny(text, unknownWords, language);

function negated(text: string, language: LanguageCode): boolean {
  // Tamil folds "not" into the verb ("சாப்பிடுவதில்லை"), so look for it anywhere in the word.
  if (language === 'ta' && /இல்லை|கிடையாது/.test(text)) return true;
  return hasAny(text, negationWords, language);
}

/** Sentences and "…, but I think …" parts, so a doubt in one part does not spoil another. */
export function clauses(text: string): string[] {
  return text.split(/(?<=[.!?।])\s+|\n+|\s*[,;]?\s+(?=(?:but|and I|and I'm|लेकिन|पर मुझे|और मुझे|ஆனால்)\s)/iu)
    .map(part => part.trim()).filter(Boolean);
}

interface RawWord { raw: string; norm: string; endsPhrase: boolean }
function rawWords(text: string): RawWord[] {
  return text.split(/\s+/).filter(Boolean).map(raw => ({
    raw: raw.replace(/^[“"'(]+|[”"'),.!?।;:]+$/gu, ''),
    norm: normalizeText(raw),
    endsPhrase: /[,.!?।;:]["”')]*$/u.test(raw),
  })).filter(word => word.norm);
}

/**
 * The words after one of `cues` ("my son ___", "allergic to ___"), up to a stop word, a number or the end of the
 * phrase. Returns the value (in the patient's own spelling) and the source words, or null.
 */
function wordsAfter(text: string, cues: string[], stops: string[], max: number): { value: string; source: string } | null {
  const words = rawWords(text);
  const stopSet = new Set(stops.map(normalizeText));
  for (const cue of [...cues].sort((a, b) => b.length - a.length)) {
    const cueWords = normalizeText(cue).split(' ');
    for (let start = 0; start + cueWords.length <= words.length; start += 1) {
      const matches = cueWords.every((cueWord, offset) => {
        const word = words[start + offset].norm;
        return /[஀-௿]/.test(cueWord) ? word.startsWith(cueWord) : word === cueWord;
      });
      if (!matches) continue;
      const last = words[start + cueWords.length - 1];
      if (last.endsPhrase) continue;
      const taken: RawWord[] = [];
      for (let index = start + cueWords.length; index < words.length && taken.length < max; index += 1) {
        const word = words[index];
        if (stopSet.has(word.norm) || /\d/.test(asciiDigits(word.norm))) break;
        taken.push(word);
        if (word.endsPhrase) break;
      }
      if (!taken.length) continue;
      return {
        value: taken.map(word => word.raw).join(' '),
        source: words.slice(start, start + cueWords.length).concat(taken).map(word => word.raw).join(' '),
      };
    }
  }
  return null;
}

const namePattern = /^[\p{L}][\p{L}\p{M} .'-]{1,78}$/u;
const validName = (value: string) => namePattern.test(value) && [...value].length >= 2 && value.split(/\s+/).length <= 4;
const capitalize = (value: string) => value.replace(/^\p{Ll}/u, letter => letter.toUpperCase());
const titleCase = (value: string) => value.split(' ').map(capitalize).join(' ');

/** Ten digits (spaces and dashes between groups allowed; +91 or 0 in front dropped). Exactly one, or null. */
function findPhone(text: string): { value: string; source: string } | null {
  const found = new Map<string, string>();
  for (const match of asciiDigits(text).matchAll(/\+?\d[\d -]{8,16}\d/g)) {
    let digits = match[0].replace(/\D/g, '');
    if (digits.length === 12 && digits.startsWith('91')) digits = digits.slice(2);
    if (digits.length === 11 && digits.startsWith('0')) digits = digits.slice(1);
    if (digits.length === 10) found.set(digits, match[0].trim());
  }
  if (found.size !== 1) return null;
  const [[value, source]] = [...found.entries()];
  return { value, source };
}

// ---- Proposals ---------------------------------------------------------------------------------

export type ProposalStatus = 'heard' | 'unsure' | 'not_known';

export interface FieldProposal {
  fieldId: string;
  status: ProposalStatus;
  value: string | null;
  /** The value as shown to the patient, in their language. */
  display: string;
  /** Words from the answer the value came from (or the doubtful words, when unsure). */
  sourceWords: string;
  /** For an unsure answer: what Pakka thinks it heard, to ask about ("penicillin"). Never saved as an answer. */
  candidate: string | null;
}

const heard = (field: FormField, value: string, source: string, language: LanguageCode): FieldProposal =>
  ({ fieldId: field.id, status: 'heard', value, display: displayValue(field.kind, value, language), sourceWords: source, candidate: null });
const unsure = (field: FormField, source: string, candidate: string | null = null): FieldProposal =>
  ({ fieldId: field.id, status: 'unsure', value: null, display: '', sourceWords: source, candidate });
const notKnown = (field: FormField, source: string, language: LanguageCode): FieldProposal =>
  ({ fieldId: field.id, status: 'not_known', value: null, display: notKnownLabel[language], sourceWords: source, candidate: null });

export function displayValue(kind: FormFieldKind, value: string, language: LanguageCode): string {
  if (value === 'none' && (kind === 'medicine_list' || kind === 'allergy')) return noneLabel[language];
  if (kind === 'sex' && (value === 'male' || value === 'female' || value === 'other')) return capitalize(packFor(language).words.sexLabels[value]);
  if (kind === 'relationship' && (relationships as readonly string[]).includes(value)) return relationshipLabels[value as Relationship][language];
  if (kind === 'yes_no' && (value === 'yes' || value === 'no')) return yesNoLabels[value][language];
  if (kind === 'mobile' && /^\d{10}$/.test(value)) return `${value.slice(0, 5)} ${value.slice(5)}`;
  if (kind === 'age') return yearsLabel[language].replace('{n}', value);
  return value;
}

function relationshipIn(text: string, language: LanguageCode): Relationship[] {
  return relationships.filter(item => wordsFor(relationshipWords[item], language).some(word => hasPhrase(text, word)));
}

function substanceIn(clause: string, language: LanguageCode): { value: string; source: string } | null {
  const english = wordsAfter(clause, ['allergic to', 'allergy to', 'allergies to', 'allergy from', 'allergic from', 'allergy with', 'allergy of'],
    substanceStops.en, 4);
  if (english) return english;
  const words = rawWords(clause);
  const cueIndex = words.findIndex(word => wordsFor(allergyCues, language).some(cue => /[஀-௿]/.test(cue) ? word.norm.startsWith(cue) : word.norm === normalizeText(cue)));
  if (cueIndex < 1) return null;
  // Hindi "पेनिसिलिन से एलर्जी", Tamil "பெனிசிலின் ஒவ்வாமை": the word before the cue (skipping "से").
  let index = cueIndex - 1;
  if (['से', 'se', 'ka', 'की', 'का'].includes(words[index].norm)) index -= 1;
  if (index < 0) return null;
  const word = words[index];
  const skip = new Set(['मुझे', 'mujhe', 'எனக்கு', 'enakku', 'i', 'am', 'have', 'any', 'कोई', 'ஏதேனும்', 'some']);
  if (skip.has(word.norm) || !validName(word.raw)) return null;
  return { value: word.raw, source: words.slice(index, cueIndex + 1).map(item => item.raw).join(' ') };
}

function medicinesIn(clause: string, language: LanguageCode): { value: string; source: string } {
  const after = wordsAfter(clause, ["i'm on", 'i am on', 'i take', 'i am taking', "i'm taking", 'taking', 'take', 'takes'], medicineStops.en, 6);
  if (after) return { value: capitalize(after.value), source: after.source };
  // Hindi and Tamil put the verb last ("मेटफॉर्मिन लेती हूँ", "மெட்ஃபார்மின் சாப்பிடுகிறேன்"): keep the medicine words.
  const trimmed = clause.replace(/[.!?।]+$/u, '').replace(/^(मैं|मै|நான்)\s+/u, '')
    .replace(/\s+(लेता|लेती|लेते|खाता|खाती|खाते)(\s+(हूँ|हूं|हैं|है|हो))?$/u, '')
    .replace(/\s+(சாப்பிடு|எடுத்து)\S*$/u, '').trim();
  return { value: capitalize(trimmed), source: clause.replace(/[.!?।]+$/u, '').trim() };
}

const firstClause = (text: string, test: (clause: string) => boolean) => clauses(text).find(test) ?? null;

/** One field from an answer to the whole section's question. Null when the answer does not mention the field. */
function fromSectionAnswer(field: FormField, text: string, language: LanguageCode): FieldProposal | null {
  const pack = packFor(language);
  switch (field.kind) {
    case 'patient_name': {
      const found = wordsAfter(text, [...pack.words.namePrefixes, ...(language === 'en' ? [] : packFor('en').words.namePrefixes)],
        wordsFor(nameStops, language).concat(pack.words.nameSuffixes), 4);
      if (!found) return null;
      return validName(found.value) ? heard(field, titleCase(found.value), found.source, language) : unsure(field, found.source);
    }
    case 'person_name': {
      const cues = [...relationships.flatMap(item => wordsFor(relationshipWords[item], language)), ...wordsFor(kinNamePrefixes, language)];
      const found = wordsAfter(text, cues, wordsFor(nameStops, language), 3);
      if (!found) return null;
      if (isHedged(found.source, language)) return unsure(field, found.source);
      return validName(found.value) ? heard(field, titleCase(found.value), found.source, language) : null;
    }
    case 'relationship': {
      const found = relationshipIn(text, language);
      if (found.length > 1) return unsure(field, text);
      if (!found.length) return null;
      const word = wordsFor(relationshipWords[found[0]], language).find(item => hasPhrase(text, item))!;
      return heard(field, found[0], word, language);
    }
    case 'mobile': {
      const found = findPhone(text);
      return found ? heard(field, found.value, found.source, language) : null;
    }
    case 'age': {
      const words = tokens(asciiDigits(text));
      const years = new Set(wordsFor(yearWords, language).map(normalizeText));
      const cues = new Set(wordsFor(ageCues, language).map(normalizeText));
      const found = words.flatMap((word, index) => /^\d{1,3}$/.test(word)
        && (years.has(words[index + 1]) || years.has(words[index + 2]) || cues.has(words[index - 1]) || cues.has(words[index - 2])) ? [word] : []);
      if (new Set(found).size !== 1) return null;
      const parts = clauses(text).flatMap(part => part.split(/\s*[,;]\s*/u));
      const clause = parts.find(part => tokens(asciiDigits(part)).includes(found[0])) ?? text;
      if (isHedged(clause, language)) return unsure(field, clause);
      const age = Number(found[0]);
      return age <= 120 ? heard(field, String(age), clause, language) : unsure(field, clause);
    }
    case 'sex': {
      const parsed = parseField('sex', text, pack);
      const english = language === 'en' ? parsed : parseField('sex', text, packFor('en'));
      const value = parsed.value ?? english.value;
      if (!value) return null;
      const said = [...packFor(language).words.sex[value as 'male'], ...packFor('en').words.sex[value as 'male']];
      const word = rawWords(text).find(item => said.includes(item.norm))?.raw ?? text;
      return heard(field, value, word, language);
    }
    case 'medicine_list': {
      const clause = firstClause(text, part => hasAny(part, medicineCues, language) && !hasAny(part, allergyCues, language));
      if (!clause) return null;
      if (field.allowUnknown && saysUnknown(clause, language)) return notKnown(field, clause, language);
      if (isHedged(clause, language)) return unsure(field, clause);
      if (negated(clause, language)) return heard(field, 'none', clause, language);
      const found = medicinesIn(clause, language);
      return found.value ? heard(field, found.value, found.source, language) : unsure(field, clause);
    }
    case 'allergy': {
      const clause = firstClause(text, part => hasAny(part, allergyCues, language));
      if (!clause) return null;
      if (field.allowUnknown && saysUnknown(clause, language)) return notKnown(field, clause, language);
      const substance = substanceIn(clause, language);
      if (isHedged(clause, language)) return unsure(field, clause, substance?.value ?? null);
      if (negated(clause, language)) return heard(field, 'none', clause, language);
      return substance ? heard(field, capitalize(substance.value), substance.source, language) : unsure(field, clause);
    }
    case 'yes_no':
      return yesNo(field, text, language);
  }
}

function yesNo(field: FormField, text: string, language: LanguageCode): FieldProposal | null {
  if (field.allowUnknown && saysUnknown(text, language)) return notKnown(field, text, language);
  if (isHedged(text, language)) return unsure(field, text);
  const pack = packFor(language);
  const plainYes = [...pack.words.yes, ...packFor('en').words.yes].some(word => hasPhrase(text, word));
  const have = hasAny(text, haveWords, language);
  const no = [...pack.words.no, ...packFor('en').words.no].some(word => hasPhrase(text, word)) || negated(text, language);
  // "जी नहीं" is a polite no: "जी" alone does not make it a yes.
  const yesWords = [...pack.words.yes, ...packFor('en').words.yes].filter(word => hasPhrase(text, word) && !['जी', 'ji'].includes(word));
  if (no && yesWords.length) return unsure(field, text);
  if (no) return heard(field, 'no', text, language);
  if (plainYes || have) return heard(field, 'yes', text, language);
  return null;
}

/** The answer to one field's own question ("What is their phone number?"). Always returns a proposal. */
function fromFieldAnswer(field: FormField, text: string, language: LanguageCode, candidate: string | null): FieldProposal {
  const pack = packFor(language);
  const trimmed = text.trim().replace(/[.!?।]+$/u, '').trim();
  if (field.allowUnknown && saysUnknown(text, language)) return notKnown(field, text, language);
  const inSentence = fromSectionAnswer(field, text, language);
  if (inSentence && inSentence.status !== 'unsure') return inSentence;
  switch (field.kind) {
    case 'patient_name':
    case 'person_name': {
      if (isHedged(text, language)) return unsure(field, text);
      const prefixes = [...wordsFor(kinNamePrefixes, language), ...pack.words.namePrefixes, ...packFor('en').words.namePrefixes, 'it is', "it's"];
      let value = trimmed;
      const lower = normalizeText(value);
      const prefix = [...prefixes].sort((a, b) => b.length - a.length).find(item => lower.startsWith(`${normalizeText(item)} `));
      if (prefix) value = value.split(/\s+/).slice(normalizeText(prefix).split(' ').length).join(' ');
      for (const suffix of pack.words.nameSuffixes) if (normalizeText(value).endsWith(` ${suffix}`)) value = value.split(/\s+/).slice(0, -1).join(' ');
      value = value.replace(/[.,!?।]+$/u, '').trim();
      return validName(value) ? heard(field, titleCase(value), trimmed, language) : unsure(field, text);
    }
    case 'age': {
      const parsed = parseField('age', text, pack);
      const value = parsed.value ?? (language === 'en' ? undefined : parseField('age', text, packFor('en')).value);
      return value ? heard(field, value, trimmed, language) : unsure(field, text);
    }
    case 'sex':
      return inSentence ?? unsure(field, text);
    case 'mobile': {
      const value = parseField('mobile', text, pack).value ?? (language === 'en' ? undefined : parseField('mobile', text, packFor('en')).value);
      return value ? heard(field, value, trimmed, language) : unsure(field, text);
    }
    case 'relationship':
      return inSentence ?? unsure(field, text);
    case 'medicine_list': {
      if (isHedged(text, language)) return unsure(field, text);
      if (negated(text, language) && tokens(text).length <= 6) return heard(field, 'none', trimmed, language);
      return trimmed.length >= 2 && trimmed.length <= 200 ? heard(field, capitalize(medicinesIn(trimmed, language).value), trimmed, language) : unsure(field, text);
    }
    case 'allergy': {
      const yes = [...pack.words.yes, ...packFor('en').words.yes].some(word => hasPhrase(text, word));
      const no = negated(text, language) || [...pack.words.no, ...packFor('en').words.no].some(word => hasPhrase(text, word));
      if (isHedged(text, language)) return unsure(field, text, candidate ?? substanceIn(text, language)?.value ?? null);
      if (no && !yes) return heard(field, 'none', trimmed, language);
      if (yes && !no && candidate) return heard(field, capitalize(candidate), trimmed, language);
      if (inSentence) return inSentence;
      // A named medicine or food on its own ("Penicillin", "peanuts").
      const words = trimmed.split(/\s+/);
      if (!yes && !no && words.length <= 4 && validName(trimmed)) return heard(field, capitalize(trimmed), trimmed, language);
      return unsure(field, text, candidate);
    }
    case 'yes_no':
      return yesNo(field, text, language) ?? unsure(field, text);
  }
}

export interface ExtractTarget {
  /** Asking one field's own question; null for the section's question. */
  fieldId: string | null;
  /** What Pakka asked about when it was not sure ("penicillin"); only for a field question. */
  candidate: string | null;
}

/**
 * Proposals from one answer. For the section's question, every field the answer mentions; for one field's question,
 * that field only. Proposals are shown to the patient and saved only when they say they are correct.
 */
export function extractAnswers(section: FormSection, text: string, language: LanguageCode, target: ExtractTarget): FieldProposal[] {
  if (!text.trim()) return [];
  if (target.fieldId) {
    const field = section.fields.find(item => item.id === target.fieldId);
    return field ? [fromFieldAnswer(field, text, language, target.candidate)] : [];
  }
  return section.fields.flatMap(field => {
    const proposal = fromSectionAnswer(field, text, language);
    return proposal ? [proposal] : [];
  });
}

/** An AI proposal, before it is checked. */
export interface AiFormProposal { fieldId: string; value: string; sourceWords: string }

/**
 * Adds AI proposals to the rules' proposals. The AI fills only what the rules could not, never a field the patient
 * sounded unsure about, and only with a value `supported` by the patient's words.
 */
export function withAiProposals(section: FormSection, rules: FieldProposal[], ai: AiFormProposal[] | null, text: string,
  language: LanguageCode, target: ExtractTarget): FieldProposal[] {
  if (!ai?.length || isHedged(text, language)) return rules;
  const out = [...rules];
  for (const proposal of ai) {
    const field = section.fields.find(item => item.id === proposal.fieldId);
    if (!field || (target.fieldId && field.id !== target.fieldId)) continue;
    const index = out.findIndex(item => item.fieldId === field.id);
    if (index >= 0 && (out[index].status !== 'unsure' || out[index].candidate)) continue;
    const value = proposal.value.trim();
    const source = proposal.sourceWords.trim();
    if (!source || !normalizeText(text).includes(normalizeText(source))) continue;
    if (!supported(field, value, text, null, language)) continue;
    const shown = field.kind === 'patient_name' || field.kind === 'person_name' ? titleCase(value) : value;
    const accepted = heard(field, shown, source, language);
    if (index >= 0) out[index] = accepted; else out.push(accepted);
  }
  return out;
}

// ---- Checking an answer before it is saved ------------------------------------------------------

/** Free text that must be copied from the patient's words (a name, a medicine). */
const copiedKinds: readonly FormFieldKind[] = ['patient_name', 'person_name', 'medicine_list', 'allergy'];

/**
 * Whether `value` is supported by the words. The rules must reach the same value, or, for free text, the value must
 * be copied from an undoubted part of the words. Used on every save and on every AI proposal.
 */
export function supported(field: FormField, value: string, exactText: string, context: string | null, language: LanguageCode): boolean {
  if (!value.trim() || value.length > 200) return false;
  const sections = { id: 'check', title: {} as Localized, summary: {} as Localized, prompt: {} as Localized, prefill: null, fields: [field] } as FormSection;
  const candidate = context && field.kind === 'allergy' ? (substanceIn(context, language)?.value ?? null) : null;
  const derived = [
    ...extractAnswers(sections, exactText, language, { fieldId: field.id, candidate }),
    ...extractAnswers(sections, exactText, language, { fieldId: null, candidate: null }),
  ];
  if (derived.some(item => item.status === 'heard' && item.value === value)) return true;
  if (!copiedKinds.includes(field.kind) || value === 'none') return false;
  const normal = normalizeText(value);
  if (!normal || !normalizeText(exactText).includes(normal)) return false;
  const clause = clauses(exactText).find(part => normalizeText(part).includes(normal)) ?? exactText;
  if (isHedged(clause, language)) return false;
  if ((field.kind === 'patient_name' || field.kind === 'person_name') && !validName(value)) return false;
  return true;
}

/** Checks an answer the browser sends to be saved. Returns a reason when it is refused. */
export function checkAnswer(field: FormField, answer: FormAnswer): string | null {
  if (answer.status === 'not_known') {
    if (!field.allowUnknown) return `"${field.label.en}" needs an answer.`;
    return answer.value === null ? null : 'A "not known" answer has no value.';
  }
  if (answer.value === null) return `"${field.label.en}" has no value.`;
  if (answer.source === 'registration') return null; // The server compares it with the registration itself.
  return supported(field, answer.value, answer.exactText, answer.context, answer.language) ? null
    : `"${field.label.en}" does not match the words given. Ask again.`;
}

// ---- Consent -------------------------------------------------------------------------------------

export type SpokenConsent = 'agreed' | 'declined' | 'unsure';

/** Rules only: an AI never decides consent. A question, a doubt or a mixed answer is "unsure": staff talk to them. */
export function consentFrom(text: string, language: LanguageCode): SpokenConsent {
  if (!text.trim() || isHedged(text, language) || saysUnknown(text, language) || hasAny(text, consentQuestions, language) || /[?？]/.test(text)) return 'unsure';
  const declines = hasAny(text, consentDecline, language) || (language === 'ta' && /இல்லை/.test(text));
  const agrees = wordsFor(consentAgree, language).some(phrase => hasPhrase(text, phrase) && !(declines && ['सहमत', 'मंजूर', 'मंज़ूर', 'சம்மதம்', 'agree'].includes(phrase)));
  if (declines && agrees) return 'unsure';
  if (declines) return 'declined';
  return agrees ? 'agreed' : 'unsure';
}
