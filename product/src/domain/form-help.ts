// A patient filling a form by voice may ask about the question instead of answering it: "next of kin ka matlab kya
// hai?", "why do you need my phone number?", "இது என்ன?". Pakka explains from fixed text written for each kind of
// field and never fills anything from the question. Text, not AI: it is the same every time and can be reviewed.
// The Hindi and Tamil explanations are drafts until a fluent speaker on the hospital's team reviews them.
import type { LanguageCode } from './languages';

/** Words that make an utterance a question about the form, not an answer to it. */
const ASKING = /\b(?:what does|what is meant|what do you mean|meaning|mean(?:s)? what|explain|why do you need|why is|why are you asking|i don'?t understand|didn'?t understand|not clear|matlab|ka matlab|kya matlab|samajh nahi|samjha nahi|samjhi nahi|samjhao|kyun chahiye|kyon chahiye|kis liye|kya hota hai|enna artham|artham enna|puriyala|puriyavillai|yen venum|edhukku)\b|मतलब|समझ नहीं|समझाइए|समझाओ|क्यों चाहिए|किस लिए|क्या होता है|அர்த்தம்|புரியவில்லை|புரியல|ஏன் வேண்டும்|எதுக்கு|என்ன அது|இது என்ன/iu;

export function isFormQuestion(words: string): boolean {
  return ASKING.test(words);
}

type Explain = Record<'en' | 'hi' | 'ta', string>;

/** What each kind of answer is, and why the hospital asks. */
const BY_KIND: Record<string, Explain> = {
  patient_name: {
    en: 'Your full name, as on your Aadhaar or ration card, so your records and reports carry the right name.',
    hi: 'आपका पूरा नाम, जैसा आधार या राशन कार्ड पर है, ताकि आपकी फ़ाइल और रिपोर्ट पर सही नाम आए।',
    ta: 'ஆதார் அல்லது ரேஷன் அட்டையில் உள்ளபடி உங்கள் முழுப் பெயர், உங்கள் பதிவுகளில் சரியான பெயர் வர.',
  },
  age: {
    en: 'How many years old you are. Doctors use it to choose safe medicine doses.',
    hi: 'आपकी उम्र कितने साल है। डॉक्टर इससे दवा की सुरक्षित मात्रा तय करते हैं।',
    ta: 'உங்களுக்கு எத்தனை வயது. பாதுகாப்பான மருந்து அளவைத் தேர்ந்தெடுக்க மருத்துவர் இதைப் பயன்படுத்துவார்.',
  },
  sex: {
    en: 'Whether you are male or female. Some tests and medicines depend on it.',
    hi: 'आप पुरुष हैं या महिला। कुछ जाँच और दवाएँ इस पर निर्भर करती हैं।',
    ta: 'நீங்கள் ஆணா பெண்ணா. சில பரிசோதனைகளும் மருந்துகளும் இதைப் பொறுத்தது.',
  },
  mobile: {
    en: 'A 10-digit phone number the hospital can call or message, for example about reports or your next visit.',
    hi: '10 अंकों का फ़ोन नंबर, जिस पर अस्पताल रिपोर्ट या अगली मुलाक़ात के बारे में फ़ोन या मैसेज कर सके।',
    ta: 'மருத்துவமனை அறிக்கைகள் அல்லது அடுத்த வருகை பற்றி அழைக்க அல்லது செய்தி அனுப்ப 10 இலக்கத் தொலைபேசி எண்.',
  },
  person_name: {
    en: 'The name of one person the hospital should call about you if needed, usually a family member. This is called next of kin.',
    hi: 'किसी एक व्यक्ति का नाम जिसे ज़रूरत पड़ने पर अस्पताल आपके बारे में फ़ोन करे, आमतौर पर परिवार का कोई सदस्य। इसे "नेक्स्ट ऑफ़ किन" कहते हैं।',
    ta: 'தேவைப்பட்டால் மருத்துவமனை உங்களைப் பற்றி அழைக்க வேண்டிய ஒருவரின் பெயர், பொதுவாகக் குடும்ப உறுப்பினர். இதை "நெக்ஸ்ட் ஆஃப் கின்" என்பார்கள்.',
  },
  relationship: {
    en: 'How that person is related to you: for example son, daughter, wife, husband or friend.',
    hi: 'वह व्यक्ति आपका क्या लगता है: जैसे बेटा, बेटी, पत्नी, पति या दोस्त।',
    ta: 'அவர் உங்களுக்கு என்ன உறவு: உதாரணமாக மகன், மகள், மனைவி, கணவர் அல்லது நண்பர்.',
  },
  medicine_list: {
    en: 'Any medicines you take now, even tablets from a shop. The doctor checks that new medicines are safe with them. If none, say none; if you don’t know, say you don’t know.',
    hi: 'जो दवाएँ आप अभी लेते हैं, दुकान से ली गोलियाँ भी। डॉक्टर देखते हैं कि नई दवा इनके साथ सुरक्षित है। कोई नहीं तो "कोई नहीं" कहिए; पता न हो तो "पता नहीं" कहिए।',
    ta: 'நீங்கள் இப்போது சாப்பிடும் மருந்துகள், கடையில் வாங்கிய மாத்திரைகளும். புதிய மருந்து அவற்றுடன் பாதுகாப்பானதா என மருத்துவர் பார்ப்பார். இல்லையென்றால் "இல்லை", தெரியவில்லை என்றால் "தெரியாது" என்று சொல்லுங்கள்.',
  },
  allergy: {
    en: 'An allergy is when a medicine or food made you ill before: rash, swelling or trouble breathing. Name it if you have one, or say no.',
    hi: 'एलर्जी का मतलब है किसी दवा या खाने से पहले तबीयत बिगड़ी हो: दाने, सूजन या साँस लेने में तकलीफ़। हो तो उसका नाम बताइए, नहीं तो "नहीं" कहिए।',
    ta: 'ஒவ்வாமை என்றால் முன்பு ஏதேனும் மருந்து அல்லது உணவால் உடல்நலம் கெட்டது: தடிப்பு, வீக்கம் அல்லது மூச்சுத் திணறல். இருந்தால் அதன் பெயரைச் சொல்லுங்கள், இல்லையென்றால் "இல்லை".',
  },
  yes_no: {
    en: 'Answer yes or no. If you are not sure, say you don’t know and staff will help.',
    hi: 'हाँ या नहीं में जवाब दीजिए। पक्का न हो तो "पता नहीं" कहिए, स्टाफ़ मदद करेगा।',
    ta: 'ஆம் அல்லது இல்லை என்று பதில் சொல்லுங்கள். உறுதியாகத் தெரியவில்லை என்றால் "தெரியாது" என்று சொல்லுங்கள், ஊழியர்கள் உதவுவார்கள்.',
  },
};

/** Field ids with a more specific explanation than their kind. */
const BY_FIELD: Record<string, Explain> = {
  ayushman_card: {
    en: 'The Ayushman Bharat card (PM-JAY) lets eligible families get hospital treatment without paying. Say yes if you have it. The desk will check it; this does not decide anything.',
    hi: 'आयुष्मान भारत कार्ड (PM-JAY) से योग्य परिवारों का अस्पताल में इलाज बिना पैसे के होता है। कार्ड है तो "हाँ" कहिए। डेस्क इसे जाँचेगा; इससे अभी कुछ तय नहीं होता।',
    ta: 'ஆயுஷ்மான் பாரத் அட்டை (PM-JAY) தகுதியுள்ள குடும்பங்களுக்கு மருத்துவமனை சிகிச்சையைப் பணமின்றிப் பெற உதவும். இருந்தால் "ஆம்" என்று சொல்லுங்கள். மேசை ஊழியர் சரிபார்ப்பார்; இது எதையும் இப்போது முடிவு செய்யாது.',
  },
};

const GENERAL: Explain = {
  en: 'Answer in your own words. Nothing is saved until you check it. If you don’t know, say you don’t know.',
  hi: 'अपने शब्दों में जवाब दीजिए। आपके देखे बिना कुछ सेव नहीं होता। पता न हो तो "पता नहीं" कहिए।',
  ta: 'உங்கள் சொந்த வார்த்தைகளில் பதில் சொல்லுங்கள். நீங்கள் சரிபார்க்கும் வரை எதுவும் சேமிக்கப்படாது. தெரியவில்லை என்றால் "தெரியாது" என்று சொல்லுங்கள்.',
};

export interface FormHelp { text: string; language: LanguageCode; draft: boolean; fieldId: string | null }

/**
 * The explanation for the field being asked (or the one the words name, like "next of kin" or "allergy"),
 * in the patient's language. Hindi and Tamil are drafts until reviewed.
 */
export function formHelp(words: string, language: LanguageCode, fields: { id: string; kind: string; label: Record<string, string> }[], askedFieldId: string | null): FormHelp {
  const lower = words.toLowerCase();
  const named = fields.find(field => Object.values(field.label).some(label => label && lower.includes(label.toLowerCase())))
    ?? (/next of kin|kin|nominee|contact person|sampark/i.test(words) ? fields.find(field => field.kind === 'person_name') : undefined)
    ?? (/allerg|एलर्जी|ஒவ்வாமை/iu.test(words) ? fields.find(field => field.kind === 'allergy') : undefined)
    ?? (/ayushman|आयुष्मान|ஆயுஷ்மான்|pm-?jay/iu.test(words) ? fields.find(field => field.id === 'ayushman_card') : undefined);
  const field = named ?? fields.find(item => item.id === askedFieldId) ?? null;
  const explain = field ? BY_FIELD[field.id] ?? BY_KIND[field.kind] ?? GENERAL : GENERAL;
  const code = (language === 'hi' || language === 'ta' ? language : 'en') as 'en' | 'hi' | 'ta';
  return { text: explain[code], language: code, draft: code !== 'en', fieldId: field?.id ?? null };
}
