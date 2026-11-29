// Phone registration (B7, docs/api-contract-phone.md): the call's steps and what the line says. Pure; the call itself
// is run by src/server/phone-service.ts on top of the same registration turns as the kiosk.
import { localized, type LocalEntry, type LocalText } from './content';
import type { LanguageCode } from './languages';
import type { RegistrationField } from './registration';

export type CallStep = 'language' | 'consent' | 'question' | 'confirm' | 'done' | 'ended';
export interface Say { text: string; language: LanguageCode; draft: boolean; }
/** What the line waits for next: keypad digits or speech; null once the call is over. */
export type Gather = { input: 'digits'; maxDigits: number; finishOnKey: '#' | null } | { input: 'speech' } | null;

const en = (text: string): LocalEntry => ({ text, status: 'reviewed', reviewedBy: 'Pakka' });
const draft = (text: string): LocalEntry => ({ text, status: 'draft', reviewedBy: null });

const LINES = {
  welcome: { en: en('Welcome to the hospital registration line. This call registers you for an outpatient visit. For English, press 1. हिंदी के लिए 2 दबाएं। தமிழுக்கு 3 அழுத்தவும்.') },
  consentKeys: { en: en('To agree, press 1. To end the call, press 2.'), hi: draft('सहमत होने के लिए 1 दबाएं। कॉल खत्म करने के लिए 2 दबाएं।'), ta: draft('ஒப்புக்கொள்ள 1 அழுத்தவும். அழைப்பை முடிக்க 2 அழுத்தவும்.') },
  ageKeys: { en: en('Type the age on the keypad, then press hash.'), hi: draft('उम्र कीपैड पर लिखें, फिर हैश दबाएं।'), ta: draft('வயதை எண் பலகையில் அழுத்தி, பிறகு ஹேஷ் அழுத்தவும்.') },
  mobileKeys: { en: en('Type the 10-digit mobile number. To use the number you are calling from, press star.'), hi: draft('10 अंकों का मोबाइल नंबर लिखें। जिस नंबर से कॉल कर रहे हैं वही रखने के लिए स्टार दबाएं।'), ta: draft('10 இலக்க கைபேசி எண்ணை அழுத்தவும். இப்போது அழைக்கும் எண்ணையே பயன்படுத்த ஸ்டார் அழுத்தவும்.') },
  speakAfter: { en: en('Please say your answer.'), hi: draft('कृपया अपना जवाब बोलें।'), ta: draft('உங்கள் பதிலைச் சொல்லுங்கள்.') },
  confirmKeys: { en: en('If this is correct, press 1. To start again, press 2.'), hi: draft('अगर यह सही है तो 1 दबाएं। फिर से शुरू करने के लिए 2 दबाएं।'), ta: draft('இது சரி என்றால் 1 அழுத்தவும். மீண்டும் தொடங்க 2 அழுத்தவும்.') },
  notUnderstood: { en: en('Sorry, I did not get that.'), hi: draft('माफ़ कीजिए, मैं समझ नहीं पाया।'), ta: draft('மன்னிக்கவும், எனக்குப் புரியவில்லை.') },
  noCallerNumber: { en: en('The number you are calling from cannot be used. Please type the mobile number.'), hi: draft('जिस नंबर से कॉल है, उसका उपयोग नहीं हो सकता। कृपया मोबाइल नंबर लिखें।'), ta: draft('நீங்கள் அழைக்கும் எண்ணைப் பயன்படுத்த முடியாது. கைபேசி எண்ணை அழுத்தவும்.') },
  tooManyTries: { en: en('We could not complete this registration by phone. Please come to the registration desk. Goodbye.'), hi: draft('फ़ोन से यह पंजीकरण पूरा नहीं हो सका। कृपया पंजीकरण काउंटर पर आएं। नमस्ते।'), ta: draft('தொலைபேசி மூலம் இந்தப் பதிவை முடிக்க முடியவில்லை. பதிவு மேசைக்கு வாருங்கள். நன்றி.') },
  declined: { en: en('Nothing has been saved. Goodbye.'), hi: draft('कुछ भी सहेजा नहीं गया। नमस्ते।'), ta: draft('எதுவும் சேமிக்கப்படவில்லை. நன்றி.') },
  done: { en: en('You are registered. Your token is {token}. Please go to {room}. We have sent your patient ID and password by text message. Goodbye.'),
    hi: draft('आपका पंजीकरण हो गया। आपका टोकन {token} है। कृपया {room} जाएं। आपकी मरीज़ आईडी और पासवर्ड एसएमएस से भेजे गए हैं। नमस्ते।'),
    ta: draft('உங்கள் பதிவு முடிந்தது. உங்கள் டோக்கன் {token}. {room} செல்லுங்கள். உங்கள் நோயாளர் அடையாள எண்ணும் கடவுச்சொல்லும் குறுஞ்செய்தியில் அனுப்பப்பட்டுள்ளன. நன்றி.') },
  sms: { en: en('Hospital registration: token {token}, {room}. Patient ID {username}, temporary password {password}. Change it after you sign in.'),
    hi: draft('अस्पताल पंजीकरण: टोकन {token}, {room}। मरीज़ आईडी {username}, अस्थायी पासवर्ड {password}। साइन इन के बाद इसे बदलें।'),
    ta: draft('மருத்துவமனைப் பதிவு: டோக்கன் {token}, {room}. நோயாளர் எண் {username}, தற்காலிக கடவுச்சொல் {password}. உள்நுழைந்த பின் மாற்றவும்.') },
} satisfies Record<string, LocalText>;

export type LineName = keyof typeof LINES;

/** One line in the call's language (English when there is no translation), with the slots filled in. */
export function line(name: LineName, language: LanguageCode, slots: Record<string, string> = {}): Say {
  const text = localized(LINES[name], language);
  return { ...text, text: text.text.replace(/\{(\w+)\}/g, (whole, key: string) => slots[key] ?? whole) };
}

/** Joins lines into what is said in one go; it is a draft if any part is. */
export function joinSay(parts: Say[], language: LanguageCode): Say {
  return { text: parts.map(part => part.text).join(' '), language, draft: parts.some(part => part.draft) };
}

/** Keypad for numbers the patient types; speech for everything else. */
export function gatherFor(field: RegistrationField): Gather {
  if (field === 'age') return { input: 'digits', maxDigits: 3, finishOnKey: '#' };
  if (field === 'mobile') return { input: 'digits', maxDigits: 10, finishOnKey: null };
  return { input: 'speech' };
}

export const LANGUAGE_KEYS: Record<string, LanguageCode> = { 1: 'en', 2: 'hi', 3: 'ta' };

/** An Indian mobile number from caller ID (+91 or 0 prefixes allowed), as 10 digits, or null. */
export function callerMobile(number: string): string | null {
  const digits = number.replace(/[\s()-]/g, '').replace(/^\+?91(?=\d{10}$)/, '').replace(/^0(?=\d{10}$)/, '');
  return /^[6-9]\d{9}$/.test(digits) ? digits : null;
}

export const MAX_TRIES = 3;
