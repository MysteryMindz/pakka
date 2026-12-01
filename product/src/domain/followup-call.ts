// A follow-up call a few days after a visit (simulated in the browser, like the registration phone line): Pakka asks
// three short questions in the patient's language and listens. Danger words raise the same safety alert as
// registration; every answer is kept exactly as said, and a short summary goes to staff as a task. Nothing is a
// diagnosis. The Hindi and Tamil lines are drafts until reviewed by a fluent speaker.
import { findDangerPhrase } from './language';
import type { LanguageCode } from './languages';

export type FollowupQuestion = 'medicines' | 'symptoms' | 'other';
export const FOLLOWUP_QUESTIONS: FollowupQuestion[] = ['medicines', 'symptoms', 'other'];

type Lines = Record<'en' | 'hi' | 'ta', string>;
const LINES: Record<'intro' | FollowupQuestion | 'closing' | 'closingUrgent', Lines> = {
  intro: {
    en: 'Hello, this is a follow-up call from the hospital about your recent visit. I have three short questions. Please answer in your own words.',
    hi: 'नमस्ते, यह अस्पताल से आपकी हाल की मुलाक़ात के बारे में फ़ॉलो-अप कॉल है। मेरे तीन छोटे सवाल हैं। अपने शब्दों में जवाब दीजिए।',
    ta: 'வணக்கம், உங்கள் சமீபத்திய வருகை பற்றி மருத்துவமனையிலிருந்து தொடர் அழைப்பு. மூன்று சிறிய கேள்விகள் உள்ளன. உங்கள் சொந்த வார்த்தைகளில் பதில் சொல்லுங்கள்.',
  },
  medicines: {
    en: 'Are you taking your medicines the way the doctor said?',
    hi: 'क्या आप दवाएँ वैसे ही ले रहे हैं जैसे डॉक्टर ने बताया था?',
    ta: 'மருத்துவர் சொன்னபடி மருந்துகளை எடுத்துக்கொள்கிறீர்களா?',
  },
  symptoms: {
    en: 'Since the visit, have you had fever, more pain, bleeding, or trouble breathing?',
    hi: 'मुलाक़ात के बाद क्या आपको बुखार, ज़्यादा दर्द, ख़ून आना, या साँस लेने में तकलीफ़ हुई है?',
    ta: 'வருகைக்குப் பிறகு காய்ச்சல், அதிக வலி, இரத்தப்போக்கு அல்லது மூச்சுத் திணறல் ஏதேனும் இருந்ததா?',
  },
  other: {
    en: 'Is anything else worrying you about your health?',
    hi: 'क्या आपकी सेहत को लेकर कोई और बात आपको परेशान कर रही है?',
    ta: 'உங்கள் உடல்நலம் பற்றி வேறு ஏதாவது கவலை இருக்கிறதா?',
  },
  closing: {
    en: 'Thank you. A nurse will read your answers. If you feel very unwell, go to the emergency department straight away.',
    hi: 'धन्यवाद। एक नर्स आपके जवाब पढ़ेंगी। अगर तबीयत बहुत ख़राब लगे, तो तुरंत इमरजेंसी में जाइए।',
    ta: 'நன்றி. ஒரு செவிலியர் உங்கள் பதில்களைப் படிப்பார். உடல்நிலை மிகவும் மோசமாக இருந்தால், உடனே அவசர சிகிச்சைப் பிரிவுக்குச் செல்லுங்கள்.',
  },
  closingUrgent: {
    en: 'Thank you. What you said needs attention, so a nurse has been alerted now. If it gets worse, go to the emergency department straight away or call 108.',
    hi: 'धन्यवाद। आपकी बात पर ध्यान देना ज़रूरी है, इसलिए अभी नर्स को अलर्ट भेजा गया है। तकलीफ़ बढ़े तो तुरंत इमरजेंसी जाइए या 108 पर कॉल कीजिए।',
    ta: 'நன்றி. நீங்கள் சொன்னது கவனிக்க வேண்டியது, எனவே இப்போது செவிலியருக்கு எச்சரிக்கை அனுப்பப்பட்டது. மோசமானால் உடனே அவசர சிகிச்சைப் பிரிவுக்குச் செல்லுங்கள் அல்லது 108 அழையுங்கள்.',
  },
};

export function followupLine(name: keyof typeof LINES, language: LanguageCode): { text: string; language: 'en' | 'hi' | 'ta'; draft: boolean } {
  const code = language === 'hi' || language === 'ta' ? language : 'en';
  return { text: LINES[name][code], language: code, draft: code !== 'en' };
}

const NO = /\b(?:no|not|nahi|nahin|illa|illai|none|never|kuch nahi|onnum illa)\b|नहीं|कुछ नहीं|இல்லை|ஒன்றும் இல்லை/iu;
const YES = /\b(?:yes|yeah|haan|ha|ji|aamaa|aama|taking|le raha|le rahi|eduthukaren)\b|हाँ|हां|ले रहा|ले रही|ஆமா|ஆம்|எடுத்துக்கொள்கிறேன்/iu;
const SYMPTOM = /\b(?:fever|pain|bleeding|blood|breath|breathing|vomit|dizzy|bukhar|dard|khoon|saans|ulti|chakkar|kaichal|vali|ratham|moochu)\b|बुखार|दर्द|ख़ून|खून|साँस|सांस|उल्टी|चक्कर|காய்ச்சல்|வலி|இரத்த|மூச்சு|வாந்தி|தலைசுற்றல்/iu;

export type AnswerFlag = 'urgent' | 'attention' | 'ok' | 'unclear';

/** How an answer reads, by rules: danger words are urgent; a symptom or a missed medicine needs attention. */
export function readFollowupAnswer(question: FollowupQuestion, exactText: string): { flag: AnswerFlag; note: string } {
  if (findDangerPhrase(exactText)) return { flag: 'urgent', note: 'Danger words: an alert was raised.' };
  const no = NO.test(exactText);
  const yes = YES.test(exactText);
  if (question === 'medicines') {
    if (no && !yes) return { flag: 'attention', note: 'Says they are not taking the medicines as told.' };
    if (yes) return { flag: 'ok', note: 'Says they are taking the medicines.' };
    return { flag: 'unclear', note: 'Answer about medicines is unclear.' };
  }
  if (question === 'symptoms') {
    if (SYMPTOM.test(exactText) && !(no && !yes && !/\bbut\b|lekin|par\b|ஆனால்/iu.test(exactText))) return { flag: 'attention', note: 'Mentions a symptom.' };
    if (no) return { flag: 'ok', note: 'No new symptoms said.' };
    if (yes) return { flag: 'attention', note: 'Says yes to a symptom.' };
    return { flag: 'unclear', note: 'Answer about symptoms is unclear.' };
  }
  if (no && !SYMPTOM.test(exactText)) return { flag: 'ok', note: 'Nothing else worrying.' };
  return exactText.trim().length > 3 ? { flag: 'attention', note: 'Has another worry.' } : { flag: 'unclear', note: 'No clear answer.' };
}

/** The task text staff read: each answer in the patient's own words, with how it reads. */
export function followupSummary(visitLabel: string, answers: { question: FollowupQuestion; exactText: string }[]): { title: string; message: string; urgent: boolean } {
  const read = answers.map(answer => ({ ...answer, ...readFollowupAnswer(answer.question, answer.exactText) }));
  const urgent = read.some(item => item.flag === 'urgent');
  const attention = read.some(item => item.flag === 'attention' || item.flag === 'unclear');
  const label: Record<FollowupQuestion, string> = { medicines: 'Medicines', symptoms: 'Symptoms', other: 'Other worries' };
  return {
    urgent,
    title: `Follow-up call ${visitLabel}: ${urgent ? 'urgent, danger words' : attention ? 'needs a call back' : 'no problems said'}`,
    message: read.map(item => `${label[item.question]}: “${item.exactText}” (${item.note})`).join('\n') + '\nRead by Pakka’s rules from the patient’s own words; not a diagnosis.',
  };
}
