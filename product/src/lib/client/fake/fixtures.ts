// Fixture data for NEXT_PUBLIC_FAKE_API=1. Copied from the contract examples and the backend's draft packs.
// The real text comes from GET /api/i18n/[code]; this file exists only so screens work before the backend lands.
import type { AppConfig, FieldKey, LanguagesResponse } from '../api';

export const config: AppConfig = { demoMode: true, providers: { ai: 'rules', stt: 'browser', tts: 'browser' } };

export const languages: LanguagesResponse = {
  default: 'en',
  languages: [
    { code: 'en', bcp47: 'en-IN', name: 'English', nativeName: 'English', script: 'Latin', status: 'draft', reviewedBy: null, speech: { serverStt: false, serverTts: false } },
    { code: 'hi', bcp47: 'hi-IN', name: 'Hindi', nativeName: 'हिन्दी', script: 'Devanagari', status: 'draft', reviewedBy: null, speech: { serverStt: false, serverTts: false } },
    { code: 'ta', bcp47: 'ta-IN', name: 'Tamil', nativeName: 'தமிழ்', script: 'Tamil', status: 'draft', reviewedBy: null, speech: { serverStt: false, serverTts: false } },
  ],
};

type Unit = 'day' | 'week' | 'month' | 'year';
export interface FakePack {
  ui: Record<string, string>;
  questions: Record<FieldKey, string>;
  errors: Record<FieldKey | 'generic', string>;
  emergencyMessage: string;
  readbackTemplate: string;
  sex: Record<'male' | 'female' | 'other', string[]>;
  sexLabels: Record<'male' | 'female' | 'other', string>;
  units: Record<Unit, string[]>;
  unitLabels: Record<Unit, string>;
  switchPhrases: string[];
  danger: string[];
  namePatterns: RegExp[];
  agePatterns: RegExp[];
  locationPatterns: RegExp[];
  problemWords: string[];
}

export const packs: Record<string, FakePack> = {
  en: {
    ui: {
      welcome: 'Welcome. Please speak in your language, or choose it below.', chooseLanguage: 'Choose language', speak: 'Speak', stop: 'Stop',
      listening: 'Listening…', typeHere: 'Type here', send: 'Send', reviewWords: 'Check the words before sending.', fromYourWords: 'From your words',
      readbackTitle: 'Is this correct?', yesCorrect: 'Yes, correct', changeSomething: 'Change something', whichToChange: 'What should I change?',
      switchedTo: "OK, I'll continue in {language}.", notHeard: 'Sorry, please say that again.', micUnavailable: 'Microphone is unavailable. Please type.',
      voiceUnavailable: 'No voice is available for this language. Please read the text.', emergencyTitle: 'Emergency help',
      draftBadge: 'Translation not yet reviewed', demoBanner: 'Demo: enter fictional details only.', tokenTitle: 'Your token',
      'fieldLabels.name': 'Name', 'fieldLabels.age': 'Age', 'fieldLabels.sex': 'Sex', 'fieldLabels.mobile': 'Mobile',
      'fieldLabels.location': 'Area and state', 'fieldLabels.problem': 'Problem', 'fieldLabels.duration': 'Since when',
      hearAgain: 'Hear again', stillNeeded: 'Still needed', filledCount: '{filled} of {total} filled', newWordsFor: 'Say or type the new {field}.',
      cancel: 'Cancel', gettingToken: 'Getting your token…', sessionExpired: 'This form timed out. Starting again.',
      connectionError: 'Could not reach the hospital system. Please try again.',
    },
    questions: {
      name: 'What is your full name?', age: 'How old are you?', sex: 'What sex should be recorded: male, female, or other?',
      mobile: 'What is your ten-digit mobile number?', location: 'What area and home state are you from?',
      problem: 'What brings you to the hospital today?', duration: 'How long has this been happening? Say a number and days, weeks, or months.',
    },
    errors: {
      name: 'Please say or type your full name.', age: 'Please give an age from 0 to 120.', sex: 'Please choose male, female, or other.',
      mobile: 'Please say exactly ten digits, with no other words.', location: 'Please give a short, clear answer.',
      problem: 'Please give a short, clear answer.', duration: 'Please give a number and a duration, such as 3 days.', generic: 'Please try again.',
    },
    emergencyMessage: 'Please seek emergency staff now. This phrase check cannot diagnose or decide urgency. Do not wait for an OPD token.',
    readbackTemplate: '{name}, age {age}, {sex}, mobile {mobile}, from {location}; {problem} for {duration}. Is that correct?',
    sex: { male: ['male', 'man', 'm'], female: ['female', 'woman', 'f'], other: ['other'] },
    sexLabels: { male: 'male', female: 'female', other: 'other' },
    units: { day: ['day', 'days'], week: ['week', 'weeks'], month: ['month', 'months'], year: ['year', 'years'] },
    unitLabels: { day: 'days', week: 'weeks', month: 'months', year: 'years' },
    switchPhrases: ['english', 'speak english', 'english please', 'in english'],
    danger: ['chest pain', "can't breathe", 'cant breathe', 'cannot breathe', 'severe bleeding', 'unconscious'],
    namePatterns: [/(?:my name is|i am|i'm)\s+([a-z][a-z .'-]+?)(?=,|\.|\band\b|\d|$)/i],
    agePatterns: [/(?:i am|i'm|age)\s+(\d{1,3})\b(?!\s*(?:days?|weeks?|months?))/i, /(\d{1,3})\s*(?:years? old|yrs? old)/i],
    locationPatterns: [/\bfrom\s+([a-z][a-z ]+?)(?=,|\.|$)/i],
    problemWords: ['fever', 'cough', 'pain', 'headache', 'rash', 'vomiting', 'weakness', 'cold'],
  },
  hi: {
    ui: {
      welcome: 'नमस्ते। अपनी भाषा में बोलिए, या नीचे भाषा चुनिए।', chooseLanguage: 'भाषा चुनें', speak: 'बोलें', stop: 'रुकें',
      listening: 'सुन रहे हैं…', typeHere: 'यहाँ लिखें', send: 'भेजें', reviewWords: 'भेजने से पहले शब्द जाँच लें।', fromYourWords: 'आपके शब्दों से',
      readbackTitle: 'क्या यह सही है?', yesCorrect: 'हाँ, सही है', changeSomething: 'कुछ बदलें', whichToChange: 'क्या बदलना है?',
      switchedTo: 'ठीक है, अब मैं {language} में बात करूँगा।', notHeard: 'माफ़ कीजिए, फिर से बोलिए।', micUnavailable: 'माइक उपलब्ध नहीं है। कृपया लिखें।',
      voiceUnavailable: 'इस भाषा की आवाज़ उपलब्ध नहीं है। लिखा हुआ पढ़ें।', emergencyTitle: 'आपातकालीन सहायता',
      draftBadge: 'अनुवाद की समीक्षा बाकी है', demoBanner: 'डेमो: केवल काल्पनिक जानकारी डालें।', tokenTitle: 'आपका टोकन',
      'fieldLabels.name': 'नाम', 'fieldLabels.age': 'उम्र', 'fieldLabels.sex': 'लिंग', 'fieldLabels.mobile': 'मोबाइल',
      'fieldLabels.location': 'इलाका और राज्य', 'fieldLabels.problem': 'समस्या', 'fieldLabels.duration': 'कब से',
      hearAgain: 'फिर से सुनें', stillNeeded: 'अभी बाकी है', filledCount: '{filled} में से {total} भरे गए', newWordsFor: '{field} के लिए नए शब्द बोलिए या लिखिए।',
      cancel: 'रद्द करें', gettingToken: 'टोकन बन रहा है…', sessionExpired: 'फ़ॉर्म का समय खत्म हो गया। फिर से शुरू कर रहे हैं।',
      connectionError: 'अस्पताल सिस्टम से जुड़ नहीं पाए। फिर से कोशिश कीजिए।',
    },
    questions: {
      name: 'आपका पूरा नाम क्या है?', age: 'आपकी उम्र कितनी है?', sex: 'लिंग क्या दर्ज करें: पुरुष, महिला या अन्य?',
      mobile: 'आपका दस अंकों का मोबाइल नंबर क्या है?', location: 'आप किस इलाके और किस राज्य से हैं?',
      problem: 'आज आप अस्पताल किस परेशानी के लिए आए हैं?', duration: 'यह कब से हो रहा है? संख्या और दिन, हफ़्ते या महीने बताइए।',
    },
    errors: {
      name: 'कृपया अपना पूरा नाम बोलिए या लिखिए।', age: 'कृपया 0 से 120 के बीच उम्र बताइए।', sex: 'कृपया पुरुष, महिला या अन्य चुनिए।',
      mobile: 'कृपया ठीक दस अंक बोलिए, कोई और शब्द नहीं।', location: 'कृपया छोटा और साफ़ जवाब दीजिए।', problem: 'कृपया छोटा और साफ़ जवाब दीजिए।',
      duration: 'कृपया संख्या और अवधि बताइए, जैसे 3 दिन।', generic: 'कृपया फिर से कोशिश कीजिए।',
    },
    emergencyMessage: 'कृपया अभी आपातकालीन स्टाफ़ से मिलिए। यह जाँच बीमारी तय नहीं कर सकती। OPD टोकन का इंतज़ार न करें।',
    readbackTemplate: '{name}, उम्र {age}, {sex}, मोबाइल {mobile}, {location} से; {problem}, {duration} से। क्या यह सही है?',
    sex: { male: ['पुरुष', 'आदमी', 'मर्द', 'purush'], female: ['महिला', 'औरत', 'स्त्री', 'mahila'], other: ['अन्य', 'anya'] },
    sexLabels: { male: 'पुरुष', female: 'महिला', other: 'अन्य' },
    units: { day: ['दिन'], week: ['हफ्ते', 'हफ़्ते', 'हफ्ता', 'सप्ताह'], month: ['महीने', 'महीना'], year: ['साल', 'वर्ष'] },
    unitLabels: { day: 'दिन', week: 'हफ़्ते', month: 'महीने', year: 'साल' },
    switchPhrases: ['hindi', 'हिंदी', 'हिन्दी', 'hindi mein bolo', 'hindi me bolo', 'हिंदी में बोलो', 'हिंदी में'],
    danger: ['सीने में दर्द', 'छाती में दर्द', 'सांस नहीं', 'साँस नहीं', 'बेहोश', 'बहुत खून'],
    namePatterns: [/मेरा नाम\s+(.+?)\s+है/u],
    agePatterns: [/उम्र\s+(\d{1,3})/u, /(\d{1,3})\s*(?:साल|वर्ष)\s*(?:का|की|के)/u],
    locationPatterns: [/([\p{L}\p{M}]+(?:\s[\p{L}\p{M}]+)?)\s+से\s+(?:हूँ|हूं|आया|आई)/u],
    problemWords: ['बुखार', 'खांसी', 'खाँसी', 'दर्द', 'उल्टी', 'कमज़ोरी', 'कमजोरी', 'जुकाम'],
  },
  ta: {
    ui: {
      welcome: 'வணக்கம். உங்கள் மொழியில் பேசுங்கள், அல்லது கீழே மொழியைத் தேர்ந்தெடுங்கள்.', chooseLanguage: 'மொழியைத் தேர்ந்தெடுங்கள்',
      speak: 'பேசுங்கள்', stop: 'நிறுத்து', listening: 'கேட்டுக்கொண்டிருக்கிறோம்…', typeHere: 'இங்கே தட்டச்சு செய்யுங்கள்', send: 'அனுப்பு',
      reviewWords: 'அனுப்பும் முன் சொற்களைச் சரிபாருங்கள்.', fromYourWords: 'உங்கள் சொற்களிலிருந்து', readbackTitle: 'இது சரியா?',
      yesCorrect: 'ஆம், சரி', changeSomething: 'ஏதாவது மாற்று', whichToChange: 'எதை மாற்ற வேண்டும்?',
      switchedTo: 'சரி, இனி {language} மொழியில் தொடர்கிறேன்.', notHeard: 'மன்னிக்கவும், மீண்டும் சொல்லுங்கள்.',
      micUnavailable: 'மைக் கிடைக்கவில்லை. தட்டச்சு செய்யுங்கள்.', voiceUnavailable: 'இந்த மொழிக்குக் குரல் கிடைக்கவில்லை. எழுத்தைப் படியுங்கள்.',
      emergencyTitle: 'அவசர உதவி', draftBadge: 'மொழிபெயர்ப்பு இன்னும் சரிபார்க்கப்படவில்லை', demoBanner: 'டெமோ: கற்பனை விவரங்களை மட்டும் உள்ளிடுங்கள்.',
      tokenTitle: 'உங்கள் டோக்கன்', 'fieldLabels.name': 'பெயர்', 'fieldLabels.age': 'வயது', 'fieldLabels.sex': 'பாலினம்',
      'fieldLabels.mobile': 'மொபைல்', 'fieldLabels.location': 'பகுதி மற்றும் மாநிலம்', 'fieldLabels.problem': 'பிரச்சனை',
      'fieldLabels.duration': 'எவ்வளவு காலமாக', hearAgain: 'மீண்டும் கேளுங்கள்', stillNeeded: 'இன்னும் தேவை',
      filledCount: '{total} இல் {filled} நிரப்பப்பட்டது', newWordsFor: '{field} க்கான புதிய சொற்களைச் சொல்லுங்கள் அல்லது தட்டச்சு செய்யுங்கள்.',
      cancel: 'ரத்து', gettingToken: 'உங்கள் டோக்கன் தயாராகிறது…', sessionExpired: 'படிவத்தின் நேரம் முடிந்தது. மீண்டும் தொடங்குகிறோம்.',
      connectionError: 'மருத்துவமனை அமைப்பை அடைய முடியவில்லை. மீண்டும் முயற்சி செய்யுங்கள்.',
    },
    questions: {
      name: 'உங்கள் முழுப் பெயர் என்ன?', age: 'உங்கள் வயது என்ன?', sex: 'பாலினம் என்ன பதிவு செய்ய வேண்டும்: ஆண், பெண் அல்லது மற்றவை?',
      mobile: 'உங்கள் பத்து இலக்க மொபைல் எண் என்ன?', location: 'நீங்கள் எந்தப் பகுதி மற்றும் எந்த மாநிலத்தைச் சேர்ந்தவர்?',
      problem: 'இன்று எந்தப் பிரச்சனைக்காக மருத்துவமனைக்கு வந்தீர்கள்?',
      duration: 'இது எவ்வளவு காலமாக இருக்கிறது? ஒரு எண்ணும் நாட்கள், வாரங்கள் அல்லது மாதங்கள் என்றும் சொல்லுங்கள்.',
    },
    errors: {
      name: 'உங்கள் முழுப் பெயரைச் சொல்லுங்கள் அல்லது தட்டச்சு செய்யுங்கள்.', age: '0 முதல் 120 வரை ஒரு வயதைச் சொல்லுங்கள்.',
      sex: 'ஆண், பெண் அல்லது மற்றவை என்று தேர்ந்தெடுங்கள்.', mobile: 'சரியாகப் பத்து இலக்கங்களை மட்டும் சொல்லுங்கள்.',
      location: 'சுருக்கமான, தெளிவான பதிலைச் சொல்லுங்கள்.', problem: 'சுருக்கமான, தெளிவான பதிலைச் சொல்லுங்கள்.',
      duration: 'ஒரு எண்ணும் காலமும் சொல்லுங்கள், எ.கா. 3 நாட்கள்.', generic: 'மீண்டும் முயற்சி செய்யுங்கள்.',
    },
    emergencyMessage: 'தயவுசெய்து இப்போதே அவசர சிகிச்சை ஊழியர்களை அணுகுங்கள். இந்தச் சோதனை நோயைக் கண்டறியாது. OPD டோக்கனுக்காகக் காத்திருக்க வேண்டாம்.',
    readbackTemplate: '{name}, வயது {age}, {sex}, மொபைல் {mobile}, {location}; {problem}, {duration}. இது சரியா?',
    sex: { male: ['ஆண்', 'aan'], female: ['பெண்', 'pen'], other: ['மற்றவை', 'மற்றவர்'] },
    sexLabels: { male: 'ஆண்', female: 'பெண்', other: 'மற்றவை' },
    units: { day: ['நாள்', 'நாட்கள்', 'நாளாக'], week: ['வாரம்', 'வாரங்கள்'], month: ['மாதம்', 'மாதங்கள்', 'மாசம்'], year: ['வருடம்', 'வருடங்கள்', 'ஆண்டு'] },
    unitLabels: { day: 'நாட்கள்', week: 'வாரங்கள்', month: 'மாதங்கள்', year: 'வருடங்கள்' },
    switchPhrases: ['tamil', 'தமிழ்', 'tamil la pesunga', 'tamil la', 'தமிழில் பேசுங்கள்', 'தமிழில்'],
    danger: ['நெஞ்சு வலி', 'நெஞ்சுவலி', 'மூச்சு விட முடியவில்லை', 'மயக்கம்', 'அதிக ரத்தப்போக்கு'],
    namePatterns: [/என் பெயர்\s+(.+?)(?=,|\.|$)/u],
    agePatterns: [/(\d{1,3})\s*வயது/u, /வயது\s+(\d{1,3})/u],
    locationPatterns: [/([\p{L}\p{M}]+)\s+(?:ஊர்|இருந்து வருகிறேன்)/u],
    problemWords: ['காய்ச்சல்', 'இருமல்', 'வலி', 'வாந்தி', 'சளி'],
  },
};
