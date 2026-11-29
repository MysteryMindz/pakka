// Hindi, Tamil and Hinglish doctor dictation and patient questions for the care plan (B6, docs/api-contract-phase2.md).
// Whole phrases with one meaning are rewritten to the English forms the care-plan rules read, for example
// "दिन में तीन बार" → "three times daily". The doctor's own words are always what is stored and shown; this
// rewritten text is only read by the rules. Anything uncertain (a bare "दो बार", "कल" = yesterday or tomorrow,
// "if needed") is left as it is or marked as a hedge or negation, so the sentence is not read: nothing is guessed.

const NUMBER_WORDS: Record<string, number> = {
  // Hindi and Hinglish
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पाँच': 5, 'पांच': 5, 'छह': 6, 'छः': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10,
  'पंद्रह': 15, 'बीस': 20, 'तीस': 30,
  ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, saat: 7, aath: 8, nau: 9, das: 10, pandrah: 15, bees: 20, tees: 30,
  // Tamil
  'ஒரு': 1, 'ஒன்று': 1, 'இரண்டு': 2, 'ரெண்டு': 2, 'மூன்று': 3, 'நான்கு': 4, 'நாலு': 4, 'ஐந்து': 5, 'அஞ்சு': 5, 'ஆறு': 6,
  'ஏழு': 7, 'எட்டு': 8, 'ஒன்பது': 9, 'பத்து': 10, 'பதினைந்து': 15, 'இருபது': 20, 'முப்பது': 30,
};
const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const NUM = `(\\d+|${Object.keys(NUMBER_WORDS).sort((a, b) => b.length - a.length).map(escape).join('|')})`;
const toNumber = (word: string) => NUMBER_WORDS[word.toLowerCase()] ?? Number(word);
/** Word edges that work for every script (\b only knows ASCII letters). */
const START = '(?<![\\p{L}\\p{M}\\p{N}])';
const END = '(?![\\p{L}\\p{M}])';
const rx = (source: string) => new RegExp(`${START}(?:${source})${END}`, 'giu');

const TIMES: Record<number, string> = { 1: 'once daily', 2: 'twice daily', 3: 'three times daily', 4: 'four times daily' };
const frequency = (word: string) => TIMES[toNumber(word)] ?? null;

type Rule = [RegExp, (...groups: string[]) => string | null];

const DAY = 'दिन|din';
const UNIT_DAY = 'दिन|din|நாள்|நாட்கள்|நாளைக்கு|நாளுக்கு|naal';
const UNIT_WEEK = 'हफ्ते|हफ़्ते|हफ्ता|हफ़्ता|सप्ताह|hafte|hafta|வாரம்|வாரங்கள்|வாரத்துக்கு';
const UNIT_MONTH = 'महीने|महीना|mahine|mahina|மாதம்|மாதங்கள்|மாதத்துக்கு';
const unitWord = (unit: string) => new RegExp(`^(?:${UNIT_WEEK})$`, 'iu').test(unit) ? 'weeks' : new RegExp(`^(?:${UNIT_MONTH})$`, 'iu').test(unit) ? 'months' : 'days';

/** Order matters: follow-ups and frequencies contain numbers and day words, so they go before durations. */
const RULES: Rule[] = [
  // Uncertainty and negation: the sentence is then not read (the doctor writes it out).
  [rx('शायद|लगभग|करीब|तकरीबन|ज़रूरत हो तो|जरूरत हो तो|ज़रूरत पड़ने पर|जरूरत पड़ने पर|हो तो|अगर|यदि|या|shayad|lagbhag|zarurat ho to|agar|தேவைப்பட்டால்|தேவைனா|சுமார்|அல்லது|இருந்தால்'), () => ' if needed '],
  [rx('मत|नहीं|ना|बंद करें|बंद कर दें|mat|nahi|nahin|வேண்டாம்|கூடாது|நிறுத்துங்கள்|நிறுத்தவும்'), () => ' not '],
  // Follow-up: "5 दिन बाद फिर आना", "5 நாள் கழித்து வாருங்கள்", "5 din baad phir aana".
  [rx(`${NUM}\\s+(${UNIT_DAY}|${UNIT_WEEK}|${UNIT_MONTH})\\s+(?:के\\s+)?(?:बाद|baad|bad|கழித்து|பிறகு|அப்புறம்)\\s+(?:(?:फिर|दोबारा|फिर से|phir|fir|dobara|மீண்டும்|திரும்ப)\\s+)?(?:आना|आइए|आइये|आएं|आएँ|आयें|दिखाना|दिखाइए|दिखाएं|दिखाएँ|मिलें|मिलना|aana|aaiye|aaye|dikhana|dikhaye|வாருங்கள்|வரவும்|வாங்க|வரணும்|வர வேண்டும்)`),
    (count, unit) => `review after ${toNumber(count)} ${unitWord(unit)}`],
  // Frequency per day, in either order.
  [rx(`(?:${DAY}|रोज़|रोज|रोजाना|रोज़ाना|प्रतिदिन|roz|rozana)\\s+(?:(?:में|me|mein|main)\\s+)?${NUM}\\s+(?:बार|दफा|दफ़ा|baar|bar|dafa)`), count => frequency(count)],
  [rx(`${NUM}\\s+(?:बार|दफा|दफ़ा|baar|bar|dafa)\\s+(?:रोज़|रोज|रोजाना|रोज़ाना|प्रतिदिन|roz|rozana|(?:${DAY})\\s+(?:में|me|mein|main))`), count => frequency(count)],
  [rx(`(?:ஒரு\\s+நாளைக்கு|ஒரு\\s+நாளுக்கு|தினமும்|தினசரி|நாளொன்றுக்கு)\\s+${NUM}\\s+(?:முறை|வேளை|தடவை|தரம்)`), count => frequency(count)],
  // Times of day said as words: a literal morning-noon-night pattern.
  [rx('सुबह[\\s-]+दोपहर[\\s-]+(?:शाम|रात)|subah[\\s-]+dopahar[\\s-]+(?:shaam|raat)|காலை[\\s-]+மதியம்[\\s-]+(?:இரவு|ராத்திரி)'), () => ' 1-1-1 '],
  [rx('सुबह[\\s-]+(?:और\\s+)?(?:शाम|रात)|subah[\\s-]+(?:aur\\s+)?(?:shaam|raat)|காலை[\\s-]+(?:மற்றும்\\s+)?(?:மாலை|இரவு|ராத்திரி)'), () => ' 1-0-1 '],
  // Food timing.
  [rx('खाने\\s+(?:के|से)\\s+(?:बाद|पश्चात)|खाना\\s+खाने\\s+के\\s+बाद|khane\\s+(?:ke|se)\\s+(?:baad|bad)|khana\\s+khane\\s+ke\\s+baad|சாப்பாட்டுக்கு\\s+(?:பின்|பிறகு|அப்புறம்)|சாப்பிட்ட\\s+(?:பின்|பிறகு)|உணவுக்கு\\s+(?:பின்|பிறகு)'), () => ' after food '],
  [rx('खाने\\s+(?:के|से)\\s+(?:पहले|पूर्व)|khane\\s+(?:ke|se)\\s+(?:pehle|pahle)|சாப்பாட்டுக்கு\\s+முன்|சாப்பிடும்\\s+முன்|சாப்பிடுவதற்கு\\s+முன்|உணவுக்கு\\s+முன்'), () => ' before food '],
  [rx('खाने\\s+के\\s+साथ|khane\\s+ke\\s+saath|சாப்பாட்டுடன்|உணவுடன்'), () => ' with food '],
  // "Per day" left without a count of times ("एक दिन में दो गोली") is not a duration: keep it unread, so the doctor
  // sees it, instead of letting the duration rule turn "एक दिन" into "for 1 day".
  [rx('एक\\s+दिन\\s+(?:में|me|mein|main)|ek\\s+din\\s+(?:me|mein|main)|ஒரு\\s+நாளைக்கு|ஒரு\\s+நாளுக்கு|நாளொன்றுக்கு'), () => ' per-day '],
  // Duration: "5 दिन (तक)", "3 நாள்", "2 hafte".
  [rx(`${NUM}\\s+(${UNIT_DAY}|${UNIT_WEEK}|${UNIT_MONTH})(?:\\s+(?:तक|tak|வரை|க்கு))?`), (count, unit) => ` for ${toNumber(count)} ${unitWord(unit)} `],
  // Dose: "एक गोली", "आधी गोली", "ஒரு மாத்திரை".
  [rx('आधी\\s+(?:गोली|टैबलेट)|aadhi\\s+goli|அரை\\s+மாத்திரை'), () => ' half tablet '],
  [rx(`${NUM}\\s+(?:गोली|गोलियाँ|गोलियां|टैबलेट|goli|goliyan|மாத்திரை|மாத்திரைகள்|டேப்லெட்)`), count => ` ${toNumber(count)} tablet `],
  [rx(`${NUM}\\s+(?:कैप्सूल|kapsool|கேப்சூல்)`), count => ` ${toNumber(count)} capsule `],
  // Strength units written in the script.
  [rx('मि\\.?\\s?ग्रा\\.?|एमजी|மி\\.?\\s?கி\\.?|எம்ஜி'), () => ' mg '],
  // Tests.
  [rx('टेस्ट|जाँच|जांच|परीक्षण|பரிசோதனை|டெஸ்ட்|சோதனை'), () => ' test '],
  [rx('और|aur|மற்றும்'), () => ' and '],
  [rx('आज|aaj|இன்று|இன்னைக்கு'), () => ' today '],
  [rx('நாளை'), () => ' tomorrow '],
  // Words that only mean "take" or join the sentence.
  [rx('लें|लेना|लीजिए|लीजिये|लेनी|लेने|खाएं|खाएँ|खाइए|खाइये|दें|दीजिए|है|हैं|की|का|के|को|में|दवा|दवाई|lena|lijiye|khana|khaye|khayen|சாப்பிடுங்கள்|சாப்பிடவும்|சாப்பிடணும்|எடுத்துக்கொள்ளுங்கள்|எடுத்துக்கொள்ளவும்|போடுங்கள்|கொடுங்கள்|மருந்து|வேண்டும்'), () => ' '],
];

/** True when the text has a letter from a script other than Latin, or a Hinglish phrase the rules know. */
const HINGLISH = /(?<![a-z])(din|roz|rozana)\s+(me|mein|main)?\s*\S+\s+(baar|bar|dafa)|(baar|bar)\s+(roz|rozana)|khane\s+(ke|se)|(\d+)\s+(din|hafte|hafta|mahine)(?![a-z])|goli|(?<![a-z])(aaj|aur|lena|lijiye|agar|turant|wapas|parhez)(?![a-z])|(?<![a-z])mat\s+(khana|khaiye|khayen|lena|piyo|peena|karna)(?![a-z])/i;
export function needsCanonical(text: string): boolean {
  return /[^\p{Script=Latin}\p{N}\p{P}\p{S}\s]/u.test(text) || HINGLISH.test(text);
}

/** The English form the care-plan rules read. Pure English text is returned unchanged. */
export function canonicalCareText(text: string): string {
  if (!needsCanonical(text)) return text;
  let out = ` ${text.replace(/।/g, '.')} `;
  for (const [pattern, replace] of RULES) {
    out = out.replace(pattern, (whole, ...groups: unknown[]) => {
      const result = replace(...groups.filter((group): group is string => typeof group === 'string'));
      return result === null ? whole : ` ${result} `;
    });
  }
  return out.replace(/\s+/g, ' ').trim();
}

// ---- Warnings and avoid items -----------------------------------------------------------------

const CONDITION = /(?<![\p{L}\p{M}])(अगर|यदि|हो\s+तो|होने\s+पर|हो\s+जाए\s+तो|हो\s+जाये\s+तो|लगे\s+तो|agar|ho\s+to|ho\s+jaye\s+to)(?![\p{L}\p{M}])|(ஆனால்|இருந்தால்|என்றால்|வந்தால்|ஆனா)(?![\p{L}\p{M}])/iu;
const RETURN_NOW = /(?<![\p{L}\p{M}])(तुरंत|फ़ौरन|फौरन|वापस\s+आ\w*|फिर\s+से\s+आ\w*|इमरजेंसी|आपातकाल\w*|अस्पताल\s+आ\w*|turant|wapas\s+aa\w*|emergency)|(உடனே|உடனடியாக|திரும்ப\s+வா\w*|அவசர|மருத்துவமனைக்கு\s+வா\w*)/iu;
const AVOID_END = /(?<![\p{L}\p{M}])(मत|न|ना)\s+(खाइए|खाइये|खाएं|खाएँ|खाना|लीजिए|लें|लेना|पीजिए|पिएं|पियें|पीना|करें|करना|कीजिए)$|(से\s+बचें|से\s+परहेज़?\s+करें|बंद\s+करें|mat\s+(khana|khaiye|khayen|lena|piyo|peena|karna)|na\s+(khaye|khayen|piyen)|se\s+bachein|parhez\s+karein)$|(சாப்பிட\s+வேண்டாம்|சாப்பிடக்\s*கூடாது|குடிக்க\s+வேண்டாம்|குடிக்கக்\s*கூடாது|செய்ய\s+வேண்டாம்|செய்யக்\s*கூடாது|எடுக்க\s+வேண்டாம்|தவிர்க்கவும்|தவிர்க்க\s+வேண்டும்|தவிருங்கள்)$/iu;
const stripEnd = (text: string) => text.replace(/[\s.!।]+$/u, '');

/** "अगर बुखार 102 से ज़्यादा हो तो तुरंत वापस आएं": a condition and a return-now phrase, both said. */
export function isLocalWarning(text: string): boolean {
  return needsCanonical(text) && CONDITION.test(text) && RETURN_NOW.test(text);
}

/** "तेल वाला खाना मत खाइए", "இனிப்பு சாப்பிட வேண்டாம்": an instruction ending in "do not …" or "avoid". */
export function isLocalAvoid(text: string): boolean {
  return needsCanonical(text) && !CONDITION.test(text) && AVOID_END.test(stripEnd(text));
}

// ---- Patient questions ------------------------------------------------------------------------

/** A Hindi, Tamil or Hinglish question → the English question the plan answers, or null. */
const QUESTION_RULES: [RegExp, (question: string) => string][] = [
  [/(कौन\s*सी|कौनसी|कौन\s*से)\s+(दवा|दवाई|दवाइयाँ|दवाइयां|गोली)\s+(खाने\s+(के|से)\s+)?(पहले)|kaun\s*si\s+(dawa|dawai|goli)\s+(khane\s+(ke|se)\s+)?(pehle|pahle)|(எந்த|என்ன)\s+(மருந்து|மாத்திரை)\s+(சாப்பாட்டுக்கு|சாப்பிடும்)\s+முன்/iu, () => 'which medicine before food'],
  [/(कौन\s*सी|कौनसी|कौन\s*से)\s+(दवा|दवाई|दवाइयाँ|दवाइयां|गोली)\s+(खाने\s+(के|से)\s+)?(बाद)|kaun\s*si\s+(dawa|dawai|goli)\s+(khane\s+(ke|se)\s+)?(baad|bad)|(எந்த|என்ன)\s+(மருந்து|மாத்திரை)\s+(சாப்பாட்டுக்கு|சாப்பிட்ட)\s+(பின்|பிறகு)/iu, () => 'which medicine after food'],
  [/कितने\s+दिन|कब\s+तक|kitne\s+din|kab\s+tak|எத்தனை\s+(நாள்|நாட்கள்|நாளைக்கு)|எவ்வளவு\s+நாள்/iu, question => `how many days ${question}`],
  [/कितनी\s+(बार|दफा)|kitni\s+(baar|bar)|எத்தனை\s+(முறை|வேளை|தடவை)/iu, question => `how many times ${question}`],
  [/कितनी\s+(गोली|गोलियाँ|गोलियां|टैबलेट)|kitni\s+goli|எத்தனை\s+மாத்திரை/iu, question => `how many tablets ${question}`],
  [/(कौन\s*सी|कौनसी|कौन\s*से|क्या)\s+(दवा|दवाई|दवाइयाँ|दवाइयां|दवाएं|गोलियाँ)\s+(लेनी|लेना|खानी|खाना)|kaun\s*si\s+(dawa|dawai)\s+(leni|lena|khani)|(என்ன|எந்த)\s+(மருந்து|மருந்துகள்|மாத்திரை)\s+(சாப்பிட|எடுக்க)/iu, () => 'what medicines do i take'],
  [/(कौन\s*से|कौन\s*सी|क्या)\s+(टेस्ट|जाँच|जांच)|kaun\s*se\s+test|(என்ன|எந்த)\s+(பரிசோதனை|டெஸ்ட்|சோதனை)/iu, () => 'what tests'],
  [/(फिर|दोबारा|अगली\s+बार)\s+कब|कब\s+(फिर|दोबारा)?\s*(आना|आऊं|आऊँ|दिखाना)|phir\s+kab|kab\s+aana|(மீண்டும்|திரும்ப)\s+எப்போது|எப்போது\s+(மீண்டும்\s+)?(வர|வரணும்)/iu, () => 'when should i come back'],
  [/क्या\s+(नहीं|न)\s+(खाना|करना|लेना)|किस\s+(से|चीज़\s+से)\s+बचना|kya\s+nahi\s+(khana|karna)|என்ன\s+(சாப்பிடக்கூடாது|செய்யக்கூடாது)|எதைத்\s+தவிர்க்க/iu, () => 'what should i avoid'],
  [/खतरे\s+के\s+(संकेत|लक्षण)|कब\s+(इमरजेंसी|आपातकाल)|khatre\s+ke\s+sanket|ஆபத்து\s+அறிகுறி|எப்போது\s+அவசர/iu, () => 'warning signs'],
];

/** The English question for a Hindi or Tamil one; English questions are returned unchanged. */
export function canonicalQuestion(question: string): string {
  if (!needsCanonical(question)) return question;
  for (const [pattern, form] of QUESTION_RULES) if (pattern.test(question)) return form(question);
  return question;
}

// ---- Dose guard in other scripts -------------------------------------------------------------

/** Spans to highlight in Hindi, Tamil and Hinglish dictation, on the doctor's own words. */
export const LOCAL_GUARD_PATTERNS: ['negation' | 'frequency' | 'duration' | 'meal' | 'number', RegExp][] = [
  ['negation', rx('मत|नहीं|ना|बंद करें|mat|nahi|nahin|வேண்டாம்|கூடாது|நிறுத்துங்கள்')],
  ['frequency', rx(`(?:${DAY}|रोज़|रोज|रोजाना|प्रतिदिन|roz|rozana)\\s+(?:(?:में|me|mein|main)\\s+)?${NUM}\\s+(?:बार|दफा|baar|bar)|${NUM}\\s+(?:बार|baar|bar)\\s+(?:रोज़|रोज|roz)|(?:ஒரு\\s+நாளைக்கு|தினமும்|தினசரி)\\s+${NUM}\\s+(?:முறை|வேளை|தடவை)|सुबह[\\s-]+(?:दोपहर[\\s-]+)?(?:और\\s+)?(?:शाम|रात)|காலை[\\s-]+(?:மதியம்[\\s-]+)?(?:மாலை|இரவு)`)],
  ['duration', rx(`${NUM}\\s+(?:${UNIT_DAY}|${UNIT_WEEK}|${UNIT_MONTH})`)],
  ['meal', rx('खाने\\s+(?:के|से)\\s+(?:बाद|पहले|साथ)|khane\\s+(?:ke|se)\\s+(?:baad|pehle)|சாப்பாட்டுக்கு\\s+(?:பின்|முன்)|சாப்பிட்ட\\s+பின்|சாப்பிடும்\\s+முன்|खाली\\s+पेट|வெறும்\\s+வயிற்றில்')],
  // A strength is highlighted with its unit ("650 mg"), as in English.
  ['number', rx(`${NUM}(?:\\s*(?:mg|mcg|g|ml|iu|units?|मि\\.?\\s?ग्रा\\.?|एमजी|மி\\.?\\s?கி\\.?|எம்ஜி))?`)],
];
