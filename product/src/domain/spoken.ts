// How staff actually say things to the assistant, in English, Hindi/Hinglish and Tamil/Tanglish: case ids read out
// as words ("IPD one", "ai pee dee zero zero one"), yes and no for a prepared card, corrections ("95 nahi, 85"),
// several requests in one breath ("… and tell the doctor") and reminder times ("in 30 minutes", "aadhe ghante baad").
// Pure functions, shared by the server (assistant rules) and the screen (spoken confirmation).

const DIGIT_WORDS: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20,
  // Hindi / Hinglish
  shunya: 0, ek: 1, do: 2, teen: 3, char: 4, chaar: 4, paanch: 5, panch: 5, chhe: 6, che: 6, chah: 6, saat: 7, sat: 7, aath: 8, aat: 8, nau: 9, das: 10,
  // Tamil (as speech engines write it in Latin letters)
  onnu: 1, ondru: 1, rendu: 2, irandu: 2, moonu: 3, munu: 3, naalu: 4, nalu: 4, anju: 5, aindhu: 5, aaru: 6, ezhu: 7, elu: 7, ettu: 8, onbadhu: 9, ombodhu: 9, pathu: 10, paththu: 10,
};
const SCRIPT_DIGITS: Record<string, number> = {
  'एक': 1, 'दो': 2, 'तीन': 3, 'चार': 4, 'पांच': 5, 'पाँच': 5, 'छह': 6, 'छः': 6, 'सात': 7, 'आठ': 8, 'नौ': 9, 'दस': 10, 'शून्य': 0,
  'ஒன்று': 1, 'ஒன்னு': 1, 'இரண்டு': 2, 'ரெண்டு': 2, 'மூன்று': 3, 'மூணு': 3, 'நான்கு': 4, 'நாலு': 4, 'ஐந்து': 5, 'அஞ்சு': 5, 'ஆறு': 6, 'ஏழு': 7, 'எட்டு': 8, 'ஒன்பது': 9, 'பத்து': 10,
};
const numberWord = (word: string): number | undefined => DIGIT_WORDS[word.toLowerCase()] ?? SCRIPT_DIGITS[word];

/** Words in a row that are all digits or number words, joined as digits ("zero zero one" → "001", "one two" → "12"). */
function digitsOf(words: string[]): string | null {
  let out = '';
  for (const word of words) {
    if (/^\d+$/.test(word)) { out += word; continue; }
    const value = numberWord(word);
    if (value === undefined) return null;
    out += String(value);
  }
  return out || null;
}

const WORD = String.raw`[\p{L}\p{M}\d]+`;
const NUMBERISH = new RegExp(String.raw`^(?:\d+|${Object.keys(DIGIT_WORDS).join('|')}|${Object.keys(SCRIPT_DIGITS).join('|')})$`, 'iu');

/**
 * Case ids and tokens as speech writes them, made readable by the id parsers: "ai pee dee one" → "IPD 1",
 * "i.p.d. zero zero two" → "IPD 002", "case number two" → "case 2", "GM three" → "GM 3", "आईपीडी एक" → "IPD 1".
 * Only number words right after an id word change, so a message's own words are left alone.
 */
export function normalizeSpokenIds(text: string): string {
  let out = text
    .replace(/\b(?:i\s*\.?\s*p\s*\.?\s*d\.?|ai\s*pee\s*dee|aipidi|eye\s*pee\s*dee)(?![\p{L}])/giu, 'IPD')
    .replace(/\b(?:o\s*\.?\s*p\s*\.?\s*d\.?|oh\s*pee\s*dee)(?![\p{L}])/giu, 'OPD')
    .replace(/आईपीडी|आई\s*पी\s*डी/gu, 'IPD').replace(/ஐபிடி|ஐ\s*பி\s*டி/gu, 'IPD');
  const words = out.split(/(\s+)/);
  const result: string[] = [];
  for (let index = 0; index < words.length; index += 1) {
    const word = words[index];
    result.push(word);
    const bare = word.replace(/[^\p{L}\p{N}-]/gu, '');
    const isId = /^(?:IPD|OPD|case|token|[A-Z]{2,3})$/u.test(bare) || /^(?:case|token|number)$/i.test(bare);
    if (!isId) continue;
    // Collect the number words that follow ("number" may sit between: "case number two").
    const following: string[] = [];
    let cursor = index + 1;
    let last = index;
    while (cursor < words.length) {
      if (/^\s+$/.test(words[cursor])) { cursor += 1; continue; }
      const next = words[cursor].replace(/[^\p{L}\p{N}]/gu, '');
      if (!next) break;
      if (/^number$/i.test(next) && !following.length) { last = cursor; cursor += 1; continue; }
      if (!NUMBERISH.test(next)) break;
      following.push(next);
      last = cursor;
      cursor += 1;
      if (/[^\p{L}\p{N}]$/u.test(words[last])) break; // "three," ends the id
    }
    // A lone digit is already fine; words or several pieces become one number.
    if (!following.length || (following.length === 1 && /^\d+$/.test(following[0]))) continue;
    const digits = digitsOf(following);
    if (!digits) continue;
    const trailing = words[last].match(/[^\p{L}\p{N}]+$/u)?.[0] ?? '';
    result.push(' ', digits + trailing);
    index = last;
  }
  return result.join('').replace(new RegExp(`(${WORD})\\s{2,}`, 'gu'), '$1 ');
}

/** Words that say yes to a prepared card ("send it", "haan bhejo", "சரி அனுப்பு"). */
const YES = /^(?:yes|yeah|yep|ok(?:ay)?|sure|confirm(?:ed)?|send(?: it)?|save(?: it)?|do it|go ahead|assign|call|allow(?: it)?|i allow|permit|dikhao|dikha do|de do|anumati hai|haan dikhao|kaattu|kaamni|अनुमति है|दिखाओ|दिखा दो|காட்டு|அனுமதி|haan?|haa|ha ji|haan ji|ji|theek(?: hai)?|thik(?: hai)?|sahi(?: hai)?|bhejo|bhej do|karo|kar do|save karo|sari|seri|aamaa?|aama|anuppu|pannu|हाँ|हां|हा|जी|ठीक(?: है)?|भेजो|भेज दो|करो|कर दो|सही(?: है)?|சரி|ஆமா|ஆமாம்|அனுப்பு|பண்ணு)$/iu;
/** Words that say no ("cancel", "nahi", "rehne do", "வேண்டாம்"). */
const NO = /^(?:no|nope|cancel|stop|don'?t|do not|leave it|never ?mind|wrong|nahi|nahin|na|mat|mat karo|rehne do|ruko|galat|venda|vendam|illa|illai|नहीं|नही|ना|मत|रहने दो|रुको|रद्द|गलत|வேண்டாம்|இல்லை|வேணாம்)$/iu;

const tidy = (text: string) => text.toLowerCase().normalize('NFC').replace(/[.,!?।"“”']/g, ' ').replace(/\s+/g, ' ').trim()
  .replace(/^(?:please|pakka|ji|okay so|so)\s+/, '').replace(/\s+(?:please|ji|na|now|abhi)$/, '');

/** A spoken answer to "Send it?": yes, no, or neither (then the words are a new request). */
export function spokenConfirmation(text: string): 'yes' | 'no' | null {
  const words = tidy(text);
  if (!words || words.split(' ').length > 4) return null;
  if (NO.test(words) || /^(?:no|nahi|nahin|cancel|illa|venda)\b/.test(words)) return 'no';
  if (YES.test(words) || /^(?:yes|haan|ha|ok|okay|sari|aama|ஆமா|சரி|हाँ|हां)\s+(?:send|bhejo|save|karo|do it|anuppu|it|ji|allow|dikhao|dikha do|de do|kaattu|दिखाओ|दिखा दो|காட்டு)$/u.test(words)) return 'yes';
  return null;
}

/**
 * A correction to the numbers just said: "95 nahi, 85", "not 95, 85", "85 not 95", "change 95 to 85",
 * "95 ki jagah 85", "95 இல்லை 85". Returns the number to replace and the new one.
 */
export function spokenCorrection(text: string): { from: string; to: string } | null {
  const t = text.replace(/[,.]/g, ' ').replace(/\s+/g, ' ').trim();
  const patterns: [RegExp, 'from-to' | 'to-from'][] = [
    [/\b(?:change|make)\s+(\d+(?:\.\d+)?)\s+(?:to|into)\s+(\d+(?:\.\d+)?)\b/i, 'from-to'],
    [/(?:^|\s)(\d+(?:\.\d+)?)\s+(?:nahi|nahin|नहीं|illa|இல்லை)\s+(?:balki\s+)?(\d+(?:\.\d+)?)(?:\s|$)/i, 'from-to'],
    [/(?:^|\s)(\d+(?:\.\d+)?)\s+(?:ki|ke)\s+jagah\s+(\d+(?:\.\d+)?)(?:\s|$)/i, 'from-to'],
    [/(?:^|\s)(\d+(?:\.\d+)?)\s+(?:की|के)\s+जगह\s+(\d+(?:\.\d+)?)(?:\s|$)/u, 'from-to'],
    [/(?:^|\s)(\d+(?:\.\d+)?)\s+ko\s+(\d+(?:\.\d+)?)\s+(?:karo|kar do)\b/i, 'from-to'],
    [/\bnot\s+(\d+(?:\.\d+)?)\s+(?:but\s+|it'?s\s+)?(\d+(?:\.\d+)?)\b/i, 'from-to'],
    [/\b(\d+(?:\.\d+)?)\s+not\s+(\d+(?:\.\d+)?)\b/i, 'to-from'],
  ];
  for (const [pattern, order] of patterns) {
    const match = t.match(pattern);
    if (!match) continue;
    const [first, second] = [match[1], match[2]];
    if (first === second) return null;
    return order === 'from-to' ? { from: first, to: second } : { from: second, to: first };
  }
  return null;
}

/** "Make it urgent", "urgent karo", "அவசரம்": raise the prepared task's priority. */
export const SAYS_MAKE_URGENT = /^(?:(?:make|mark)\s+(?:it|this|that)\s+urgent|urgent\s+(?:karo|kar do|banao|hai)|(?:it'?s|this is)\s+urgent|urgent|jaldi|अर्जेंट(?: करो)?|ज़रूरी|அவசரம்)[.!]?$/iu;

/** "Wrong case, IPD-002", "galat case, IPD 2 hai", "same for IPD-002", "IPD-002 ke liye bhi". */
export function retarget(text: string): 'replace' | 'repeat' | null {
  if (/\b(?:same|also|bhi|again)\b.*\b(?:for|ke liye|ka|ki)\b|\b(?:for|ke liye)\b.*\b(?:too|as well|bhi)\b|^same for\b|^(?:and|aur) for\b/i.test(text)) return 'repeat';
  if (/\b(?:wrong|galat|not that)\s+(?:case|patient|marij|mareez)\b|\bcase\s+(?:galat|wrong)\b|தவறான/i.test(text)) return 'replace';
  return null;
}

/** "Cancel that", "nahi rehne do", "galat hai": drop the cards still waiting. */
export const SAYS_CANCEL = /^(?:cancel(?: (?:that|it|this|all))?|never ?mind|forget it|leave it|nahi(?:,)? rehne do|rehne do|mat (?:bhejo|karo)|galat hai|scrap that|வேண்டாம்|रहने दो|रद्द करो)[.!]?$/iu;

/** Joining words between two requests in one breath. */
const JOINS = /\s+(?:,\s*)?(?:and then|and also|and|then|aur phir|aur|phir|also|और|फिर|மற்றும்|அப்புறம்|பிறகு)\s+/iu;

/** One utterance split into the requests it holds ("BP 150 by 95 for IPD-002 and tell the doctor"). At most three. */
export function splitRequests(text: string): string[] {
  const parts = text.split(JOINS).map(part => part.trim().replace(/^[,;]\s*|[,;]\s*$/g, '')).filter(Boolean);
  return parts.length > 1 ? parts.slice(0, 3) : [text];
}

/**
 * A reminder's delay in minutes: "in 30 minutes", "after an hour", "in 2 hours", "in half an hour", "30 minute baad",
 * "aadhe ghante mein", "1 ghante baad", "30 நிமிடம் கழித்து". Null when no time is said; capped at a day.
 */
export function reminderMinutes(text: string): number | null {
  const t = text.toLowerCase();
  if (/\b(?:half an hour|half hour|aadhe ghante|aadha ghanta|आधे घंटे|அரை மணி)/iu.test(t)) return 30;
  if (/\b(?:an hour|one hour|ek ghante|ek ghanta|ghante bhar|एक घंटे)\b/iu.test(t)) return 60;
  const minutes = t.match(/(\d{1,4})\s*(?:min(?:ute)?s?|mins?|minute|मिनट|நிமிட(?:ம்|ங்கள்)?)/u);
  if (minutes) return Math.min(Math.max(Number(minutes[1]), 1), 1440);
  const hours = t.match(/(\d{1,2})\s*(?:hours?|hrs?|ghante|ghanta|घंटे|घंटा|மணி(?: நேரம்)?)/u);
  if (hours) return Math.min(Number(hours[1]) * 60, 1440);
  return null;
}

/** The thing to be reminded of, without "remind me", the time and the case ("to recheck BP" → "Recheck BP"). */
export function reminderMessage(text: string): string {
  const message = text
    .replace(/\b(?:please\s+)?(?:remind me|set a reminder|reminder|mujhe yaad dila(?:na|o|do|iye)?|yaad dila(?:na|o|do|iye)?)\b/giu, ' ')
    .replace(/\b(?:in|after)\s+(?:half an hour|half hour|an hour|one hour|\d{1,4}\s*(?:min(?:ute)?s?|mins?|hours?|hrs?))\b/giu, ' ')
    .replace(/\b(?:aadhe ghante|aadha ghanta|ek ghante|\d{1,4}\s*(?:minute|min|ghante|ghanta))\s*(?:baad|mein|me)?\b/giu, ' ')
    .replace(/\d{1,4}\s*(?:मिनट|घंटे)\s*(?:बाद|में)?/gu, ' ')
    .replace(/\s*\b(?:for|on|of)?\s*\b(?:SYN[\s-]*)?(?:OPD|IPD)[\s-]*\d+\b/giu, ' ')
    .replace(/^\s*(?:to|that|ka|ki|ke|का|की|के)\s+/iu, '')
    .replace(/\s+/g, ' ').replace(/^[,:\s]+|[,:\s.]+$/g, '').replace(/^(?:to|that)\s+/i, '');
  return message ? message.charAt(0).toUpperCase() + message.slice(1) : '';
}
