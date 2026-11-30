// Language registry and pack validation. Packs are data (seed/i18n/<code>.json);
// adding a language means adding a pack and a registry row, not changing rules.

// Prototype languages. Draft te/bn/or packs are parked in seed/i18n/later/ until after the prototype.
export const languageCodes = ['en', 'hi', 'ta'] as const;
export type LanguageCode = typeof languageCodes[number];

export interface LanguageInfo {
  code: LanguageCode;
  /** Browser speech tag (SpeechRecognition / speechSynthesis). */
  bcp47: string;
  /** Sarvam API code; differs from bcp47 for Odia (od-IN). */
  sarvamCode: string;
  name: string;
  nativeName: string;
  script: string;
  /** Unicode block used for script detection; null for Latin. */
  scriptRange: [number, number] | null;
}

export const languageInfo: Record<LanguageCode, LanguageInfo> = {
  en: { code: 'en', bcp47: 'en-IN', sarvamCode: 'en-IN', name: 'English', nativeName: 'English', script: 'Latin', scriptRange: null },
  hi: { code: 'hi', bcp47: 'hi-IN', sarvamCode: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी', script: 'Devanagari', scriptRange: [0x0900, 0x097f] },
  ta: { code: 'ta', bcp47: 'ta-IN', sarvamCode: 'ta-IN', name: 'Tamil', nativeName: 'தமிழ்', script: 'Tamil', scriptRange: [0x0b80, 0x0bff] },
};
// Later rows (keep in sync with seed/i18n/later/):
//   te: te-IN / te-IN, Telugu, [0x0c00, 0x0c7f]   bn: bn-IN / bn-IN, Bengali, [0x0980, 0x09ff]
//   or: or-IN / od-IN (Sarvam uses od-IN), Odia, [0x0b00, 0x0b7f]

export function isLanguageCode(value: unknown): value is LanguageCode {
  return typeof value === 'string' && (languageCodes as readonly string[]).includes(value);
}

export function languageFromSarvam(code: string | null | undefined): LanguageCode | null {
  if (!code) return null;
  return languageCodes.find(item => languageInfo[item].sarvamCode === code) ?? null;
}

export const uiKeys = [
  'welcome', 'chooseLanguage', 'speak', 'stop', 'listening', 'typeHere', 'send', 'reviewWords', 'fromYourWords',
  'readbackTitle', 'yesCorrect', 'changeSomething', 'whichToChange', 'switchedTo', 'notHeard', 'micUnavailable',
  'voiceUnavailable', 'emergencyTitle', 'draftBadge', 'demoBanner', 'tokenTitle',
  'fieldLabels.name', 'fieldLabels.age', 'fieldLabels.sex', 'fieldLabels.mobile', 'fieldLabels.location',
  'fieldLabels.problem', 'fieldLabels.duration',
  'hearAgain', 'stillNeeded', 'filledCount', 'newWordsFor', 'cancel', 'gettingToken', 'sessionExpired', 'connectionError',
  // Phase 2 patient screen (P8). Medicine-card labels are clinical: show them from the playback language's pack.
  'carePlanTitle', 'medicines', 'tests', 'warnings', 'avoid', 'followUp', 'morning', 'afternoon', 'night',
  'beforeFood', 'afterFood', 'withFood', 'listen', 'repeatBack', 'repeatBackSend', 'askQuestion', 'talkingWithDoctor',
  'waitingForDoctor', 'planChanged', 'awaitingReview',
  // Consent note, kiosk sign-in slip, patient questions and bridge labels.
  'consentDraft', 'receiptSignIn', 'receiptId', 'receiptPassword', 'receiptWriteDown', 'receiptReturning', 'receiptClears',
  'receiptDone', 'receiptOpen', 'receiptReview', 'askHint', 'askSend', 'fromDoctorWords', 'savedForDoctor', 'yourQuestions',
  'doctorWords', 'doctorOwnWords',
  // Hospital guide (B4) and the Ask page (B2). The guide's step sentences come from the server; these are the screen's labels.
  'guideTitle', 'guideDone', 'guideWhereNow', 'guideSay', 'guideSend', 'guideCurrent', 'guideFinished', 'guideFloor',
  'guideHelpDesk', 'guidePlanChanged',
  'askTitle', 'askLabel', 'askGet', 'askFromHospital', 'askPerson', 'askDirections',
  // Scheme help (B8): the patient panel's labels and its three questions.
  'schemeTitle', 'schemeIntro', 'schemeAyushmanCard', 'schemeRationCard', 'schemeState', 'schemeYes', 'schemeNo', 'schemeNotSure',
  'schemeCheck', 'schemeMightApply', 'schemeAskDesk', 'schemeNone', 'schemeDocuments', 'schemeSource', 'schemeLastChecked',
  'schemeDeskWillCheck', 'schemeDeskChecked',
  // Patient-facing screens moved off hard-coded English: token, header, sign-in, password, patient pages, kiosk headers.
  'tokenWaitingTitle', 'tokenCalledTitle', 'tokenExpiredTitle', 'tokenAhead', 'tokenEstimate', 'tokenEstimateNote', 'tokenNoDoctor',
  'tokenGoNow', 'tokenExpiredNote', 'tokenWhereToGo', 'tokenUnavailable', 'tokenReviewTitle', 'tokenReviewText', 'tokenMyCarePlan', 'tokenMyToken',
  'navMyVisit', 'navChangePassword', 'navLogOut', 'checkingSignIn', 'noAccess', 'goToYourPage', 'rolePatient',
  'loginTitle', 'loginId', 'loginPassword', 'loginShow', 'loginHide', 'loginButton', 'loginSigningIn', 'loginPatientHint', 'loginWrong',
  'loginLocked', 'loginNote',
  'pwTitle', 'pwTemporary', 'pwCurrent', 'pwNew', 'pwRepeat', 'pwSubmit', 'pwTooShort', 'pwDifferent', 'pwSame', 'pwWrongCurrent', 'pwReminder', 'pwReminderLater',
  'myVisitsTitle', 'myVisitsNone', 'myVisitsLatest', 'myVisitsToken', 'myVisitsChangePw', 'patientNote', 'repeatSaved', 'guideFictional',
  'schemeFictional', 'schemeNotThisVisit', 'schemeChange',
  'registerTitle', 'registerNote', 'askPageTitle', 'askPageNote',
  // The printed QR poster at the entrance (B13): all three languages appear on one sheet.
  'posterTitle', 'posterScan', 'posterHelp',
  // Hands-free voice: Pakka listens after each question and sends after a visible countdown that can be stopped.
  'handsFree', 'sendingIn', 'stopToEdit',
] as const;
export type UiKey = typeof uiKeys[number];

/** Placeholders the screens fill in; every pack must keep them. */
const UI_SLOTS: [UiKey, string][] = [
  ['tokenAhead', '{count}'], ['tokenEstimate', '{minutes}'], ['tokenEstimateNote', '{basis}'], ['tokenGoNow', '{room}'],
  ['loginLocked', '{minutes}'], ['pwNew', '{minimum}'], ['pwTooShort', '{minimum}'], ['myVisitsToken', '{token}'],
];

export const packFields = ['name', 'age', 'sex', 'mobile', 'location', 'problem', 'duration'] as const;
export type PackField = typeof packFields[number];
export const durationUnits = ['day', 'week', 'month', 'year'] as const;
export type DurationUnit = typeof durationUnits[number];
export const sexValues = ['male', 'female', 'other'] as const;
export type SexValue = typeof sexValues[number];

export interface LanguagePack {
  code: LanguageCode;
  /** Only a human-reviewed pack may carry clinical playback. */
  status: 'draft' | 'reviewed';
  reviewedBy: string | null;
  ui: Record<UiKey, string>;
  questions: Record<PackField, string>;
  errors: Record<PackField | 'generic', string>;
  emergencyMessage: string;
  /** Placeholders: {name} {age} {sex} {mobile} {location} {problem} {duration}. */
  readbackTemplate: string;
  words: {
    yes: string[];
    no: string[];
    sex: Record<SexValue, string[]>;
    sexLabels: Record<SexValue, string>;
    /**
     * Number words (lower case) to values; digits in any Indian script are handled separately. Includes the
     * compounds generated from the pack's optional `numberStems` (Tamil tens stems such as "நாற்பத்த்": 40).
     */
    numbers: Record<string, number>;
    durationUnits: Record<DurationUnit, string[]>;
    durationLabels: Record<DurationUnit, string>;
    /** Leading phrases stripped from a name answer, e.g. "my name is". */
    namePrefixes: string[];
    /** Trailing words stripped from a name answer, e.g. Hindi "है". */
    nameSuffixes: string[];
    /** Uncertainty words ("maybe", "about", "or"). A numeric answer containing one is refused, never guessed. */
    hedges: string[];
    /** Words that follow a number to mean "times" ("two times", "दो बार", "இரண்டு வேளை"). */
    timesWords: string[];
    /** Single words meaning a count of times a day ("once", "twice"). */
    frequencyWords: Record<string, number>;
    /** Phrases for food timing in a repeat-back. */
    beforeFood: string[];
    afterFood: string[];
    /** Words for a tablet or capsule ("tablet", "गोली", "மாத்திரை"). */
    tabletWords: string[];
  };
  /** Danger phrases (lower case). A limited phrase check, not triage. */
  danger: string[];
  /** Phrases that explicitly ask to switch to this language. */
  switchPhrases: string[];
  /** Romanised words that suggest this language in Latin-script text (e.g. Hinglish "hai"). */
  latinMarkers: string[];
}

function fail(code: string, path: string): never {
  throw new Error(`Language pack ${code}: invalid or missing ${path}`);
}

function isText(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= 600;
}

function textRecord<K extends string>(code: string, path: string, value: unknown, keys: readonly K[]): Record<K, string> {
  if (!value || typeof value !== 'object') fail(code, path);
  const record = value as Record<string, unknown>;
  for (const key of keys) if (!isText(record[key])) fail(code, `${path}.${key}`);
  return Object.fromEntries(keys.map(key => [key, (record[key] as string).trim()])) as Record<K, string>;
}

function wordList(code: string, path: string, value: unknown, allowEmpty = false): string[] {
  if (!Array.isArray(value) || (!allowEmpty && value.length === 0) || !value.every(isText)) fail(code, path);
  return (value as string[]).map(word => word.trim().toLowerCase().normalize('NFC'));
}

/** Tamil independent vowel → its vowel sign, used when a unit word joins a tens stem. */
const tamilVowelSigns: Record<string, string> = {
  'அ': '', 'ஆ': 'ா', 'இ': 'ி', 'ஈ': 'ீ', 'உ': 'ு', 'ஊ': 'ூ', 'எ': 'ெ', 'ஏ': 'ே', 'ஐ': 'ை', 'ஒ': 'ொ', 'ஓ': 'ோ',
};
const TAMIL_VIRAMA = '்';

/**
 * Adds Tamil compound numbers built from tens stems: a stem ending in a pulli (நாற்பத்த்) joins a unit word,
 * so a vowel-initial unit takes the vowel as a sign (நாற்பத்தைந்து = 45) and a consonant-initial one takes
 * உ/இ (முப்பத்துமூன்று, முப்பத்திமூணு). The stem with உ/இ alone is the tens value (நாற்பத்தி ஐந்து → 40 + 5).
 */
function withCompoundNumbers(numbers: Record<string, number>, stems: Record<string, number>): Record<string, number> {
  const out = { ...numbers };
  const add = (word: string, value: number) => { const key = word.normalize('NFC'); if (!(key in out)) out[key] = value; };
  const units = Object.entries(numbers).filter(([word, value]) => value >= 1 && value <= 9 && !/\p{Script=Latin}/u.test(word));
  for (const [stem, tens] of Object.entries(stems)) {
    const open = stem.slice(0, -1);
    add(`${open}ு`, tens);
    add(`${open}ி`, tens);
    for (const [unit, value] of units) {
      const sign = tamilVowelSigns[unit[0]];
      if (sign !== undefined) add(open + sign + unit.slice(1), tens + value);
      else { add(`${open}ு${unit}`, tens + value); add(`${open}ி${unit}`, tens + value); }
    }
  }
  return out;
}

function numberStems(code: string, value: unknown): Record<string, number> {
  if (value === undefined) return {};
  if (!value || typeof value !== 'object') fail(code, 'words.numberStems');
  for (const [stem, tens] of Object.entries(value)) {
    if (!stem.trim().endsWith(TAMIL_VIRAMA) || !Number.isInteger(tens) || (tens as number) < 20 || (tens as number) > 90 || (tens as number) % 10 !== 0) {
      fail(code, `words.numberStems.${stem}`);
    }
  }
  return Object.fromEntries(Object.entries(value).map(([stem, tens]) => [stem.trim(), tens as number]));
}

/** Validates untrusted pack JSON. Throws with the first missing or invalid path. */
export function validatePack(expected: LanguageCode, data: unknown): LanguagePack {
  if (!data || typeof data !== 'object') fail(expected, 'pack');
  const pack = data as Record<string, unknown>;
  if (pack.code !== expected) fail(expected, 'code');
  if (pack.status !== 'draft' && pack.status !== 'reviewed') fail(expected, 'status');
  const reviewedBy = pack.reviewedBy === null ? null : isText(pack.reviewedBy) ? pack.reviewedBy.trim() : fail(expected, 'reviewedBy');
  if (pack.status === 'reviewed' && !reviewedBy) fail(expected, 'reviewedBy (required for a reviewed pack)');
  const words = pack.words as Record<string, unknown> | undefined;
  if (!words || typeof words !== 'object') fail(expected, 'words');
  const sex = words.sex as Record<string, unknown> | undefined;
  if (!sex || typeof sex !== 'object') fail(expected, 'words.sex');
  const units = words.durationUnits as Record<string, unknown> | undefined;
  if (!units || typeof units !== 'object') fail(expected, 'words.durationUnits');
  const numbers = words.numbers as Record<string, unknown> | undefined;
  if (!numbers || typeof numbers !== 'object' || Object.keys(numbers).length === 0) fail(expected, 'words.numbers');
  for (const [word, value] of Object.entries(numbers)) {
    if (!Number.isInteger(value) || (value as number) < 0 || (value as number) > 100) fail(expected, `words.numbers.${word}`);
  }
  const readbackTemplate = isText(pack.readbackTemplate) ? pack.readbackTemplate : fail(expected, 'readbackTemplate');
  for (const slot of packFields) if (!readbackTemplate.includes(`{${slot}}`)) fail(expected, `readbackTemplate slot {${slot}}`);
  const ui = textRecord(expected, 'ui', pack.ui, uiKeys);
  if (!ui.switchedTo.includes('{language}')) fail(expected, 'ui.switchedTo slot {language}');
  if (!ui.receiptClears.includes('{seconds}')) fail(expected, 'ui.receiptClears slot {seconds}');
  // A translation that drops a slot would show a sentence with the number or room missing.
  for (const [key, slot] of UI_SLOTS) if (!ui[key].includes(slot)) fail(expected, `ui.${key} slot ${slot}`);
  return {
    code: expected,
    status: pack.status,
    reviewedBy,
    ui,
    questions: textRecord(expected, 'questions', pack.questions, packFields),
    errors: textRecord(expected, 'errors', pack.errors, [...packFields, 'generic'] as const),
    emergencyMessage: isText(pack.emergencyMessage) ? pack.emergencyMessage.trim() : fail(expected, 'emergencyMessage'),
    readbackTemplate,
    words: {
      yes: wordList(expected, 'words.yes', words.yes),
      no: wordList(expected, 'words.no', words.no),
      sex: { male: wordList(expected, 'words.sex.male', sex.male), female: wordList(expected, 'words.sex.female', sex.female),
        other: wordList(expected, 'words.sex.other', sex.other) },
      sexLabels: textRecord(expected, 'words.sexLabels', words.sexLabels, sexValues),
      numbers: withCompoundNumbers(
        Object.fromEntries(Object.entries(numbers).map(([word, value]) => [word.trim().toLowerCase().normalize('NFC'), value as number])),
        numberStems(expected, words.numberStems)),
      durationUnits: { day: wordList(expected, 'words.durationUnits.day', units.day), week: wordList(expected, 'words.durationUnits.week', units.week),
        month: wordList(expected, 'words.durationUnits.month', units.month), year: wordList(expected, 'words.durationUnits.year', units.year) },
      durationLabels: textRecord(expected, 'words.durationLabels', words.durationLabels, durationUnits),
      namePrefixes: wordList(expected, 'words.namePrefixes', words.namePrefixes, true),
      nameSuffixes: wordList(expected, 'words.nameSuffixes', words.nameSuffixes, true),
      hedges: wordList(expected, 'words.hedges', words.hedges),
      timesWords: wordList(expected, 'words.timesWords', words.timesWords),
      frequencyWords: (() => {
        const value = words.frequencyWords as Record<string, unknown> | undefined;
        if (!value || typeof value !== 'object') fail(expected, 'words.frequencyWords');
        for (const [word, count] of Object.entries(value)) if (!Number.isInteger(count) || (count as number) < 1 || (count as number) > 6) fail(expected, `words.frequencyWords.${word}`);
        return Object.fromEntries(Object.entries(value).map(([word, count]) => [word.trim().toLowerCase().normalize('NFC'), count as number]));
      })(),
      beforeFood: wordList(expected, 'words.beforeFood', words.beforeFood),
      afterFood: wordList(expected, 'words.afterFood', words.afterFood),
      tabletWords: wordList(expected, 'words.tabletWords', words.tabletWords),
    },
    danger: wordList(expected, 'danger', pack.danger),
    switchPhrases: wordList(expected, 'switchPhrases', pack.switchPhrases),
    latinMarkers: wordList(expected, 'latinMarkers', pack.latinMarkers, true),
  };
}
