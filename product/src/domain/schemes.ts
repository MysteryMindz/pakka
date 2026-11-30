// Scheme help (B8, docs/api-contract-schemes.md): which of the hospital's listed schemes might apply, from three answers
// and the visit. Pakka never decides eligibility: results say "might apply" or "ask the desk", every reason is built
// from the answers (nothing invented), and the desk checks the official portal. Pure; storage is in the server.
import { hasPhrase, localized, type LocalEntry, type LocalText, type Scheme, type SchemeQuestion, type VisitType } from './content';
import { packFor } from './language-packs';
import type { LanguageCode } from './languages';
import { normalizeText } from './text';

export type YesNoNotSure = 'yes' | 'no' | 'not_sure';
export interface SchemeAnswers {
  ayushmanCard: YesNoNotSure | null;
  rationCard: YesNoNotSure | null;
  state: string | null;
  /** From the visit, never from the request. */
  visitType: VisitType;
  /** From the registered age, never from the request; null when the age is not recorded. */
  age70: 'yes' | 'no' | null;
}
export type Shown = { text: string; language: LanguageCode; draft: boolean };

// ---- States -------------------------------------------------------------------------------------

/** Two-letter codes Pakka uses for states and union territories, with names to spot in a registered place. */
export const STATES: Record<string, string[]> = {
  AP: ['andhra pradesh', 'आंध्र प्रदेश', 'ஆந்திரப் பிரதேசம்'], AR: ['arunachal pradesh'], AS: ['assam', 'असम'], BR: ['bihar', 'बिहार'],
  CT: ['chhattisgarh', 'छत्तीसगढ़'], GA: ['goa', 'गोवा'], GJ: ['gujarat', 'गुजरात'], HR: ['haryana', 'हरियाणा'],
  HP: ['himachal pradesh', 'हिमाचल प्रदेश'], JH: ['jharkhand', 'झारखंड'], KA: ['karnataka', 'कर्नाटक', 'கர்நாடகா'],
  KL: ['kerala', 'केरल', 'கேரளா'], MP: ['madhya pradesh', 'मध्य प्रदेश'], MH: ['maharashtra', 'महाराष्ट्र'], MN: ['manipur'],
  ML: ['meghalaya'], MZ: ['mizoram'], NL: ['nagaland'], OD: ['odisha', 'orissa', 'ओडिशा', 'उड़ीसा', 'ஒடிசா'], PB: ['punjab', 'पंजाब'],
  RJ: ['rajasthan', 'राजस्थान'], SK: ['sikkim'], TN: ['tamil nadu', 'tamilnadu', 'तमिलनाडु', 'தமிழ்நாடு'], TG: ['telangana', 'तेलंगाना', 'தெலங்கானா'],
  TR: ['tripura'], UP: ['uttar pradesh', 'उत्तर प्रदेश'], UK: ['uttarakhand', 'उत्तराखंड'], WB: ['west bengal', 'पश्चिम बंगाल', 'மேற்கு வங்காளம்'],
  AN: ['andaman and nicobar'], CH: ['chandigarh', 'चंडीगढ़'], DH: ['dadra and nagar haveli', 'daman and diu'], DL: ['delhi', 'दिल्ली', 'டெல்லி'],
  JK: ['jammu and kashmir', 'जम्मू और कश्मीर'], LA: ['ladakh'], LD: ['lakshadweep'], PY: ['puducherry', 'pondicherry', 'पुडुचेरी', 'புதுச்சேரி'],
};
export const isStateCode = (value: unknown): value is string => typeof value === 'string' && value in STATES;

/** The state named in a registered place ("Ganjam, Odisha" → OD), only when exactly one is named. */
export function stateFromPlace(place: string | null): string | null {
  if (!place) return null;
  const padded = ` ${normalizeText(place)} `;
  const found = Object.entries(STATES).filter(([, names]) => names.some(name => hasPhrase(padded, name))).map(([code]) => code);
  return found.length === 1 ? found[0] : null;
}

// ---- Answers ------------------------------------------------------------------------------------

export class InvalidSchemeAnswers extends Error {
  constructor(message: string) { super(message); this.name = 'InvalidSchemeAnswers'; }
}

/** The patient's answers: only ayushmanCard, rationCard and state; visit type and age come from the visit. */
export function parseSchemeAnswers(value: unknown): { ayushmanCard: YesNoNotSure; rationCard: YesNoNotSure; state: string | null } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new InvalidSchemeAnswers('answers must be an object.');
  const input = value as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!['ayushmanCard', 'rationCard', 'state'].includes(key)) throw new InvalidSchemeAnswers(`Unknown answer "${key.slice(0, 40)}"; visit type and age come from the visit.`);
  }
  const yesNo = (key: 'ayushmanCard' | 'rationCard') => {
    const answer = input[key];
    if (answer !== 'yes' && answer !== 'no' && answer !== 'not_sure') throw new InvalidSchemeAnswers(`${key} must be yes, no or not_sure.`);
    return answer;
  };
  const state = input.state === undefined || input.state === null || input.state === '' ? null : input.state;
  if (state !== null && !isStateCode(state)) throw new InvalidSchemeAnswers('state must be a two-letter state code, like OD or TN.');
  return { ayushmanCard: yesNo('ayushmanCard'), rationCard: yesNo('rationCard'), state };
}

// ---- Reasons (non-clinical; Hindi and Tamil await a fluent reviewer) ----------------------------

const en = (text: string): LocalEntry => ({ text, status: 'reviewed', reviewedBy: 'Pakka' });
const draft = (text: string): LocalEntry => ({ text, status: 'draft', reviewedBy: null });
const REASONS: Record<string, LocalText> = {
  'ayushmanCard.yes': { en: en('You said you have an Ayushman card.'), hi: draft('आपने बताया कि आपके पास आयुष्मान कार्ड है।'), ta: draft('உங்களிடம் ஆயுஷ்மான் அட்டை உள்ளது என்று சொன்னீர்கள்.') },
  'ayushmanCard.no': { en: en('You said you do not have an Ayushman card.'), hi: draft('आपने बताया कि आपके पास आयुष्मान कार्ड नहीं है।'), ta: draft('உங்களிடம் ஆயுஷ்மான் அட்டை இல்லை என்று சொன்னீர்கள்.') },
  'ayushmanCard.unsure': { en: en('You were not sure about an Ayushman card.'), hi: draft('आप आयुष्मान कार्ड के बारे में पक्का नहीं थे।'), ta: draft('ஆயுஷ்மான் அட்டை பற்றி உங்களுக்கு உறுதியாகத் தெரியவில்லை.') },
  'rationCard.yes': { en: en('You said you have a ration card.'), hi: draft('आपने बताया कि आपके पास राशन कार्ड है।'), ta: draft('உங்களிடம் குடும்ப அட்டை உள்ளது என்று சொன்னீர்கள்.') },
  'rationCard.no': { en: en('You said you do not have a ration card.'), hi: draft('आपने बताया कि आपके पास राशन कार्ड नहीं है।'), ta: draft('உங்களிடம் குடும்ப அட்டை இல்லை என்று சொன்னீர்கள்.') },
  'rationCard.unsure': { en: en('You were not sure about a ration card.'), hi: draft('आप राशन कार्ड के बारे में पक्का नहीं थे।'), ta: draft('குடும்ப அட்டை பற்றி உங்களுக்கு உறுதியாகத் தெரியவில்லை.') },
  'age70.yes': { en: en('Your registered age is 70 or more.'), hi: draft('आपकी दर्ज उम्र 70 या उससे ज़्यादा है।'), ta: draft('பதிவு செய்த உங்கள் வயது 70 அல்லது அதற்கு மேல்.') },
  'age70.no': { en: en('Your registered age is under 70.'), hi: draft('आपकी दर्ज उम्र 70 से कम है।'), ta: draft('பதிவு செய்த உங்கள் வயது 70-க்குக் கீழ்.') },
  'age70.unsure': { en: en('Your age is not recorded.'), hi: draft('आपकी उम्र दर्ज नहीं है।'), ta: draft('உங்கள் வயது பதிவு செய்யப்படவில்லை.') },
  stateUnknown: { en: en('This scheme depends on your state, which is not known yet.'), hi: draft('यह योजना आपके राज्य पर निर्भर है, जो अभी पता नहीं है।'), ta: draft('இந்தத் திட்டம் உங்கள் மாநிலத்தைப் பொறுத்தது; அது இன்னும் தெரியவில்லை.') },
  forAdmission: { en: en('This scheme is for admissions, not OPD visits.'), hi: draft('यह योजना भर्ती के लिए है, ओपीडी के लिए नहीं।'), ta: draft('இந்தத் திட்டம் உள்நோயாளர் சேர்க்கைக்கு, புறநோயாளர் வருகைக்கு அல்ல.') },
  forOpd: { en: en('This scheme is for OPD visits, not admissions.'), hi: draft('यह योजना ओपीडी के लिए है, भर्ती के लिए नहीं।'), ta: draft('இந்தத் திட்டம் புறநோயாளர் வருகைக்கு, உள்நோயாளர் சேர்க்கைக்கு அல்ல.') },
};

function reasons(keys: string[], language: LanguageCode): Shown {
  const parts = keys.map(key => localized(REASONS[key], language));
  return { text: parts.map(part => part.text).join(' '), language: parts[0]?.language ?? language, draft: parts.some(part => part.draft) };
}

// ---- Matching -----------------------------------------------------------------------------------

export interface SchemeResultItem {
  schemeId: string; name: Shown; summary: Shown; documents: Shown; why: Shown;
  source: { title: string; url: string }; lastCheckedOn: string;
}
export interface SchemeMatch { mightApply: SchemeResultItem[]; askDesk: SchemeResultItem[]; notForThisVisit: SchemeResultItem[]; }

const answerOf = (answers: SchemeAnswers, question: SchemeQuestion) => answers[question];

/**
 * A scheme "might apply" when any of its answers matches and it is for this kind of visit and state. A matching
 * scheme whose state or answers are uncertain goes to "ask the desk"; one for another kind of visit goes to
 * "not for this visit". Schemes for another state are left out.
 */
export function matchSchemes(schemes: Scheme[], answers: SchemeAnswers, language: LanguageCode): SchemeMatch {
  const result: SchemeMatch = { mightApply: [], askDesk: [], notForThisVisit: [] };
  for (const scheme of schemes) {
    if (scheme.states.length && answers.state && !scheme.states.includes(answers.state)) continue;
    const stateUnknown = scheme.states.length > 0 && !answers.state;
    const matched = scheme.match.anyOf.filter(rule => answerOf(answers, rule.question) === rule.is);
    const uncertain = scheme.match.anyOf.filter(rule => { const answer = answerOf(answers, rule.question); return answer === 'not_sure' || answer === null; });
    if (!matched.length && !uncertain.length) continue;
    const item = (why: string[]): SchemeResultItem => ({
      schemeId: scheme.id, name: localized(scheme.name, language), summary: localized(scheme.summary, language),
      documents: localized(scheme.documents, language), why: reasons(why, language), source: scheme.source, lastCheckedOn: scheme.lastCheckedOn,
    });
    const keys = (rules: typeof matched, suffix?: string) => [...new Set(rules.map(rule => `${rule.question}.${suffix ?? rule.is}`))];
    if (scheme.appliesTo.length && !scheme.appliesTo.includes(answers.visitType)) {
      // Only a scheme that matches the answers is worth saying "not for this visit" about.
      if (matched.length) result.notForThisVisit.push(item([scheme.appliesTo.includes('admission') ? 'forAdmission' : 'forOpd']));
    } else if (matched.length && !stateUnknown) {
      result.mightApply.push(item(keys(matched)));
    } else {
      result.askDesk.push(item([...keys(matched), ...keys(uncertain, 'unsure'), ...(stateUnknown ? ['stateUnknown'] : [])]));
    }
  }
  return result;
}

// ---- Questions ----------------------------------------------------------------------------------

/** The three questions, worded from the language pack (draft packs are labelled). */
export function schemeQuestionsFor(language: LanguageCode) {
  const pack = packFor(language);
  const shown = (text: string): Shown => ({ text, language, draft: pack.status !== 'reviewed' });
  return [
    { key: 'ayushmanCard', text: shown(pack.ui.schemeAyushmanCard), answers: ['yes', 'no', 'not_sure'] },
    { key: 'rationCard', text: shown(pack.ui.schemeRationCard), answers: ['yes', 'no', 'not_sure'] },
    { key: 'state', text: shown(pack.ui.schemeState), answers: Object.keys(STATES) },
  ];
}
