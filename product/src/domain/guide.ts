// The hospital guide (B4, docs/api-contract-guide.md): today's next steps from the doctor's published care plan,
// with rooms from the hospital's published content. Pure; storage of done marks is in src/server/guide-service.ts.
// Nothing is inferred: a step exists only because the doctor said a test, a medicine or a follow-up.
import type { CareItem } from './care-plan';
import { hasPhrase, localized, type LocalEntry, type LocalText, type Room, type RoomService } from './content';
import { findDangerPhrase } from './language';
import type { LanguageCode } from './languages';
import { normalizeText } from './text';

export type LocalizedText = { text: string; language: LanguageCode; draft: boolean };
export type TestService = Extract<RoomService, 'lab' | 'xray' | 'scan' | 'ecg'>;
const TEST_SERVICES: TestService[] = ['lab', 'xray', 'scan', 'ecg'];

export interface GuideRoom { roomId: string; name: LocalizedText; floor: string; directions: LocalizedText; }
export interface GuideStep {
  id: string;
  kind: 'test' | 'pharmacy' | 'followup';
  service: RoomService | null;
  instruction: LocalizedText;
  tests?: { name: string; when: string | null }[];
  doctorWords?: string[];
  room: GuideRoom | null;
  done: boolean;
  doneAt: string | null;
}
export type GuideStatus = 'ready' | 'not_published' | 'stale';
export interface GuideView {
  status: GuideStatus;
  planRevision: number | null;
  fictional: boolean;
  language: LanguageCode;
  steps: GuideStep[];
  current: string | null;
  complete: boolean;
  message: LocalizedText | null;
}

// ---- Sentences (non-clinical; Hindi and Tamil await a fluent reviewer) ------------------------

type Sentence = 'test' | 'testHelpDesk' | 'pharmacy' | 'pharmacyHelpDesk' | 'followup' | 'notPublished' | 'stale' | 'complete' | 'doneThen' | 'unknown';
const en = (text: string): LocalEntry => ({ text, status: 'reviewed', reviewedBy: 'Pakka' });
const draft = (text: string): LocalEntry => ({ text, status: 'draft', reviewedBy: null });

const SENTENCES: Record<Sentence, LocalText> = {
  test: { en: en('Go to {room} for: {tests}.'), hi: draft('इन जाँचों के लिए {room} जाएँ: {tests}।'), ta: draft('இந்தப் பரிசோதனைகளுக்கு {room} செல்லுங்கள்: {tests}.') },
  testHelpDesk: { en: en('Ask at the help desk ({desk}) where to go for: {tests}.'), hi: draft('सहायता डेस्क ({desk}) पर पूछें कि इन जाँचों के लिए कहाँ जाना है: {tests}।'), ta: draft('இந்தப் பரிசோதனைகளுக்கு எங்கே செல்ல வேண்டும் என்று உதவி மேசையில் ({desk}) கேளுங்கள்: {tests}.') },
  pharmacy: { en: en('Collect your medicines at {room}.'), hi: draft('अपनी दवाइयाँ {room} से लें।'), ta: draft('உங்கள் மருந்துகளை {room}-இல் வாங்கிக் கொள்ளுங்கள்.') },
  pharmacyHelpDesk: { en: en('Ask at the help desk ({desk}) where to collect your medicines.'), hi: draft('सहायता डेस्क ({desk}) पर पूछें कि दवाइयाँ कहाँ से लेनी हैं।'), ta: draft('மருந்துகளை எங்கே வாங்குவது என்று உதவி மேசையில் ({desk}) கேளுங்கள்.') },
  followup: { en: en("Your doctor's words about your next visit:"), hi: draft('अगली बार आने के बारे में आपके डॉक्टर के शब्द:'), ta: draft('அடுத்த வருகை பற்றி உங்கள் மருத்துவர் சொன்னது:') },
  notPublished: { en: en('Your doctor has not published your plan yet. Please wait, or ask a nurse.'), hi: draft('आपके डॉक्टर ने अभी आपकी योजना जारी नहीं की है। कृपया प्रतीक्षा करें, या नर्स से पूछें।'), ta: draft('உங்கள் மருத்துவர் இன்னும் உங்கள் திட்டத்தை வெளியிடவில்லை. காத்திருங்கள், அல்லது செவிலியரிடம் கேளுங்கள்.') },
  stale: { en: en('Your doctor is updating your plan. Please wait, or ask a nurse.'), hi: draft('आपके डॉक्टर आपकी योजना बदल रहे हैं। कृपया प्रतीक्षा करें, या नर्स से पूछें।'), ta: draft('உங்கள் மருத்துவர் உங்கள் திட்டத்தைப் புதுப்பிக்கிறார். காத்திருங்கள், அல்லது செவிலியரிடம் கேளுங்கள்.') },
  complete: { en: en('You have finished all steps for today.'), hi: draft('आज के सभी कदम पूरे हो गए।'), ta: draft('இன்றைய அனைத்துப் படிகளும் முடிந்தன.') },
  doneThen: { en: en('Marked done.'), hi: draft('पूरा दर्ज किया।'), ta: draft('முடிந்ததாகக் குறிக்கப்பட்டது.') },
  unknown: { en: en("Say 'where now' or 'I am done', or use the buttons."), hi: draft("'अब कहाँ' या 'हो गया' बोलें, या बटन दबाएँ।"), ta: draft("'இப்போ எங்கே' அல்லது 'முடிந்தது' என்று சொல்லுங்கள், அல்லது பொத்தான்களைப் பயன்படுத்துங்கள்.") },
};

function fill(template: LocalizedText, slots: Record<string, string>): LocalizedText {
  return { ...template, text: template.text.replace(/\{(\w+)\}/g, (whole, key: string) => slots[key] ?? whole) };
}

export function sentence(name: Sentence, language: LanguageCode, slots: Record<string, string> = {}, extraDraft = false): LocalizedText {
  const text = fill(localized(SENTENCES[name], language), slots);
  return extraDraft ? { ...text, draft: true } : text;
}

// ---- Steps ------------------------------------------------------------------------------------

/** Which room service a test needs, from the doctor's test name. */
export function serviceForTest(name: string): TestService {
  const text = ` ${normalizeText(name)} `;
  if (/ x ?ray|xray/.test(text)) return 'xray';
  if (/ (scan|ultrasound|usg|ct|mri|sonography)/.test(text)) return 'scan';
  if (/ (ecg|ekg|echo)/.test(text)) return 'ecg';
  return 'lab';
}

function guideRoom(room: Room, language: LanguageCode): GuideRoom {
  return { roomId: room.id, name: localized(room.name, language), floor: room.floor, directions: localized(room.directions, language) };
}

export interface GuideInput {
  status: GuideStatus;
  planRevision: number | null;
  items: CareItem[];
  rooms: Room[];
  helpDesk: LocalText;
  fictional: boolean;
  language: LanguageCode;
  done: Map<string, string>;
}

/** The guide view. Steps only when the plan is published and current; stale steps are never shown. */
export function buildGuide(input: GuideInput): GuideView {
  const { language } = input;
  const base = { planRevision: input.status === 'ready' ? input.planRevision : null, fictional: input.fictional, language };
  if (input.status !== 'ready') {
    return { ...base, status: input.status, steps: [], current: null, complete: false,
      message: sentence(input.status === 'stale' ? 'stale' : 'notPublished', language) };
  }
  const roomFor = (service: RoomService) => input.rooms.find(room => room.services?.includes(service));
  const desk = localized(input.helpDesk, language);
  const steps: GuideStep[] = [];
  const mark = (id: string) => ({ done: input.done.has(id), doneAt: input.done.get(id) ?? null });

  for (const service of TEST_SERVICES) {
    const tests = input.items.flatMap(item => item.type === 'test' && serviceForTest(item.name) === service ? [{ name: item.name, when: item.when }] : []);
    if (!tests.length) continue;
    const room = roomFor(service);
    const names = tests.map(test => test.name).join(', ');
    const id = `test-${service}`;
    steps.push({ id, kind: 'test', service, tests, ...mark(id),
      instruction: room
        ? sentence('test', language, { room: localized(room.name, language).text, tests: names }, localized(room.name, language).draft)
        : sentence('testHelpDesk', language, { desk: desk.text, tests: names }, desk.draft),
      room: room ? guideRoom(room, language) : null });
  }
  if (input.items.some(item => item.type === 'medicine')) {
    const room = roomFor('pharmacy');
    steps.push({ id: 'pharmacy', kind: 'pharmacy', service: 'pharmacy', ...mark('pharmacy'),
      instruction: room
        ? sentence('pharmacy', language, { room: localized(room.name, language).text }, localized(room.name, language).draft)
        : sentence('pharmacyHelpDesk', language, { desk: desk.text }, desk.draft),
      room: room ? guideRoom(room, language) : null });
  }
  const followups = input.items.flatMap(item => item.type === 'followup' ? [item.text] : []);
  if (followups.length) {
    steps.push({ id: 'followup', kind: 'followup', service: null, instruction: sentence('followup', language),
      doctorWords: followups, room: null, ...mark('followup') });
  }
  const current = steps.find(step => !step.done)?.id ?? null;
  const complete = steps.length > 0 && current === null;
  return { ...base, status: 'ready', steps, current, complete, message: complete ? sentence('complete', language) : null };
}

/** What to say for the current step: its instruction and, when there is a room, the directions. */
export function whereNow(view: GuideView): LocalizedText {
  const step = view.steps.find(item => item.id === view.current);
  if (!step) return view.message ?? sentence('complete', view.language);
  const parts = [step.instruction.text];
  if (step.room) parts.push(`${step.room.floor}. ${step.room.directions.text}`);
  if (step.doctorWords) parts.push(step.doctorWords.join(' '));
  const draftAny = step.instruction.draft || Boolean(step.room && (step.room.directions.draft || step.room.directions.language !== view.language));
  return { text: parts.join(' '), language: step.instruction.language, draft: draftAny };
}

// ---- Voice ------------------------------------------------------------------------------------

export type GuideIntent = 'where_now' | 'done' | 'danger' | 'unknown';

const INTENT_WORDS: Record<'done' | 'where_now', Record<LanguageCode, string[]>> = {
  done: {
    en: ['done', 'finished', 'completed', 'i am done', "i'm done", 'over'],
    hi: ['हो गया', 'हो गई', 'हो गयी', 'खत्म', 'ख़त्म', 'पूरा हुआ', 'ho gaya', 'ho gayi', 'khatam'],
    ta: ['முடிந்தது', 'முடிஞ்சது', 'முடிச்சிட்டேன்', 'ஆச்சு', 'mudinjathu', 'mudinjidhu', 'aachu'],
  },
  where_now: {
    en: ['where', 'what next', 'next step', 'what now', 'which room'],
    hi: ['कहाँ', 'कहां', 'अब क्या', 'आगे क्या', 'kahan', 'kaha', 'ab kya'],
    ta: ['எங்கே', 'எங்க', 'அடுத்து', 'இப்போ என்ன', 'enga', 'engey', 'aduthu'],
  },
};

function said(text: string, phrases: string[]): boolean {
  const padded = ` ${normalizeText(text)} `;
  return phrases.some(phrase => hasPhrase(padded, phrase));
}

/** The guide intent in the sent language or English. Both "done" and "where" words: unknown (nobody guesses). */
export function guideIntent(exactText: string, language: LanguageCode): GuideIntent {
  if (findDangerPhrase(exactText)) return 'danger';
  const words = (intent: 'done' | 'where_now') => [...new Set([...INTENT_WORDS[intent][language], ...INTENT_WORDS[intent].en])];
  const done = said(exactText, words('done'));
  const where = said(exactText, words('where_now'));
  if (done === where) return 'unknown';
  return done ? 'done' : 'where_now';
}
