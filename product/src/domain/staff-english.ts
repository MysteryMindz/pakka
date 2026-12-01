// English for staff, without an AI: a doctor or nurse who does not read Devanagari or Tamil still needs the patient's name
// and complaint. Names are spelled in English letters by rule (सुनीता शर्मा → Sunita Sharma, முருகன் → Murugan);
// common symptom words come from a short word list (बुखार और खांसी → fever and cough). The patient's own words always stay
// on screen beside it. When an AI translation exists, screens prefer it; this is the floor that always works.

const DEV_VOWELS: Record<string, string> = { 'अ': 'a', 'आ': 'aa', 'इ': 'i', 'ई': 'ee', 'उ': 'u', 'ऊ': 'oo', 'ऋ': 'ri', 'ए': 'e', 'ऐ': 'ai', 'ओ': 'o', 'औ': 'au', 'ऑ': 'o' };
const DEV_SIGNS: Record<string, string> = { 'ा': 'a', 'ि': 'i', 'ी': 'i', 'ु': 'u', 'ू': 'oo', 'ृ': 'ri', 'े': 'e', 'ै': 'ai', 'ो': 'o', 'ौ': 'au', 'ॉ': 'o' };
const DEV_CONSONANTS: Record<string, string> = {
  'क': 'k', 'ख': 'kh', 'ग': 'g', 'घ': 'gh', 'ङ': 'n', 'च': 'ch', 'छ': 'chh', 'ज': 'j', 'झ': 'jh', 'ञ': 'n', 'ट': 't', 'ठ': 'th', 'ड': 'd', 'ढ': 'dh', 'ण': 'n',
  'त': 't', 'थ': 'th', 'द': 'd', 'ध': 'dh', 'न': 'n', 'प': 'p', 'फ': 'ph', 'ब': 'b', 'भ': 'bh', 'म': 'm', 'य': 'y', 'र': 'r', 'ल': 'l', 'व': 'v',
  'श': 'sh', 'ष': 'sh', 'स': 's', 'ह': 'h', 'क़': 'q', 'ख़': 'kh', 'ग़': 'gh', 'ज़': 'z', 'ड़': 'r', 'ढ़': 'rh', 'फ़': 'f', 'ळ': 'l',
};
const NUKTA: Record<string, string> = { 'क': 'क़', 'ख': 'ख़', 'ग': 'ग़', 'ज': 'ज़', 'ड': 'ड़', 'ढ': 'ढ़', 'फ': 'फ़' };

/** Devanagari word → English letters, with the inherent "a" dropped at the end of a word (राम → Ram, कमला → Kamala). */
function devanagariWord(word: string): string {
  const chars = [...word.normalize('NFC')];
  let out = '';
  for (let index = 0; index < chars.length; index += 1) {
    let char = chars[index];
    if (chars[index + 1] === '़' && NUKTA[char]) { char = NUKTA[char]; index += 1; }
    const consonant = DEV_CONSONANTS[char];
    if (consonant) {
      const next = chars[index + 1];
      out += consonant;
      if (next === '्') { index += 1; continue; }
      if (next && DEV_SIGNS[next] !== undefined) continue;
      // Inherent "a": kept inside a word, dropped at its end.
      const atEnd = index + 1 >= chars.length || /[ंँः]/u.test(next ?? '') && index + 2 >= chars.length;
      if (!atEnd) out += 'a';
      continue;
    }
    if (DEV_SIGNS[char] !== undefined) { out += DEV_SIGNS[char]; continue; }
    if (DEV_VOWELS[char]) { out += DEV_VOWELS[char]; continue; }
    if (char === 'ं' || char === 'ँ') { out += 'n'; continue; }
    if (char === 'ः') { out += 'h'; continue; }
    if (char === '्') continue;
    out += char;
  }
  return out;
}

const TA_VOWELS: Record<string, string> = { 'அ': 'a', 'ஆ': 'aa', 'இ': 'i', 'ஈ': 'ee', 'உ': 'u', 'ஊ': 'oo', 'எ': 'e', 'ஏ': 'e', 'ஐ': 'ai', 'ஒ': 'o', 'ஓ': 'o', 'ஔ': 'au' };
const TA_SIGNS: Record<string, string> = { 'ா': 'a', 'ி': 'i', 'ீ': 'i', 'ு': 'u', 'ூ': 'oo', 'ெ': 'e', 'ே': 'e', 'ை': 'ai', 'ொ': 'o', 'ோ': 'o', 'ௌ': 'au' };
const TA_CONSONANTS: Record<string, string> = {
  'க': 'k', 'ங': 'ng', 'ச': 's', 'ஞ': 'nj', 'ட': 't', 'ண': 'n', 'த': 'th', 'ந': 'n', 'ப': 'p', 'ம': 'm', 'ய': 'y', 'ர': 'r', 'ல': 'l', 'வ': 'v',
  'ழ': 'zh', 'ள': 'l', 'ற': 'r', 'ன': 'n', 'ஜ': 'j', 'ஷ': 'sh', 'ஸ': 's', 'ஹ': 'h',
};
/** Between vowels (or after a nasal) Tamil k, t, th, p are said g, d, dh, b: முருகன் → Murugan, பாண்டியன் → Pandiyan. */
const SOFT: Record<string, string> = { 'k': 'g', 't': 'd', 'th': 'dh', 'p': 'b' };

function tamilWord(word: string): string {
  const chars = [...word.normalize('NFC')];
  let out = '';
  let previousSound: 'vowel' | 'nasal' | 'other' | 'start' = 'start';
  for (let index = 0; index < chars.length; index += 1) {
    const char = chars[index];
    const consonant = TA_CONSONANTS[char];
    if (consonant) {
      const next = chars[index + 1];
      // A consonant right before another (with ்) keeps its hard sound; ச after a consonant is "ch" (லட்சுமி → Latchumi).
      let sound = consonant;
      if (SOFT[consonant] && (previousSound === 'vowel' || previousSound === 'nasal') && next !== '்') sound = SOFT[consonant];
      if (consonant === 's' && previousSound === 'other') sound = 'ch';
      out += sound;
      if (next === '்') { index += 1; previousSound = ['n', 'm', 'ng', 'nj'].includes(consonant) ? 'nasal' : 'other'; continue; }
      if (next && TA_SIGNS[next] !== undefined) { out += TA_SIGNS[next]; index += 1; previousSound = 'vowel'; continue; }
      out += 'a';
      previousSound = 'vowel';
      continue;
    }
    if (TA_VOWELS[char]) { out += TA_VOWELS[char]; previousSound = 'vowel'; continue; }
    out += char;
    previousSound = 'other';
  }
  return out;
}

const DEVANAGARI = /[ऀ-ॿ]/u;
const TAMIL = /[஀-௿]/u;
const capitalize = (word: string) => word ? word.charAt(0).toUpperCase() + word.slice(1) : word;

/** A name (or any text) in English letters. Latin text comes back unchanged. */
export function transliterate(text: string, options: { capitalize?: boolean } = {}): string {
  return text.split(/(\s+|[,.;:!?()]+)/u).map(part => {
    const latin = DEVANAGARI.test(part) ? devanagariWord(part) : TAMIL.test(part) ? tamilWord(part) : part;
    return options.capitalize && latin !== part ? capitalize(latin) : latin;
  }).join('');
}

/** Common complaint words: Hindi and Tamil (spoken forms included) → English. Matched by the start of a word. */
const GLOSSARY: [string, string][] = [
  // Hindi
  ['सिरदर्द', 'headache'], ['बुखार', 'fever'], ['खांसी', 'cough'], ['खाँसी', 'cough'], ['जुकाम', 'cold'], ['ज़ुकाम', 'cold'], ['दर्द', 'pain'], ['सिर', 'head'],
  ['पेट', 'stomach'], ['उल्टी', 'vomiting'], ['दस्त', 'loose motions'], ['सांस', 'breathing'], ['साँस', 'breathing'], ['चक्कर', 'dizziness'], ['कमजोरी', 'weakness'],
  ['कमज़ोरी', 'weakness'], ['गला', 'throat'], ['गले', 'throat'], ['घाव', 'wound'], ['चोट', 'injury'], ['सूजन', 'swelling'], ['खुजली', 'itching'], ['छाती', 'chest'],
  ['सीने', 'chest'], ['कमर', 'back'], ['पैर', 'leg'], ['हाथ', 'hand'], ['आंख', 'eye'], ['आँख', 'eye'], ['कान', 'ear'], ['दांत', 'tooth'], ['दाँत', 'tooth'],
  ['जलन', 'burning'], ['ठंड', 'chills'], ['और', 'and'], ['में', 'in'], ['से', 'since'], ['दिन', 'days'], ['हफ्ते', 'weeks'], ['हफ़्ते', 'weeks'], ['महीने', 'months'],
  ['तेज', 'high'], ['तेज़', 'high'], ['थोड़ा', 'mild'], ['बहुत', 'severe'], ['बच्चा', 'child'], ['गर्भ', 'pregnancy'],
  // Tamil
  ['தலைவலி', 'headache'], ['தலைசுற்றல்', 'dizziness'], ['காய்ச்சல்', 'fever'], ['இருமல்', 'cough'], ['சளி', 'cold'], ['வலி', 'pain'], ['தலை', 'head'],
  ['வயிற்று', 'stomach'], ['வயிறு', 'stomach'], ['வாந்தி', 'vomiting'], ['பேதி', 'loose motions'], ['மூச்சு', 'breathing'], ['தொண்டை', 'throat'],
  ['நெஞ்சு', 'chest'], ['முதுகு', 'back'], ['கால்', 'leg'], ['கை', 'hand'], ['கண்', 'eye'], ['காது', 'ear'], ['பல்', 'tooth'], ['வீக்கம்', 'swelling'],
  ['அரிப்பு', 'itching'], ['காயம்', 'wound'], ['சோர்வு', 'weakness'], ['எரிச்சல்', 'burning'], ['மற்றும்', 'and'], ['நாள்', 'days'], ['நாட்கள்', 'days'],
  ['வாரம்', 'weeks'], ['மாதம்', 'months'], ['அதிக', 'severe'], ['கொஞ்சம்', 'mild'],
];

export interface StaffEnglish { text: string; complete: boolean }

/**
 * A complaint in English from the word list. Known words are translated; anything else is spelled in English letters, and
 * `complete` says whether every word was known (if not, staff should check the original or ask).
 */
export function glossEnglish(text: string): StaffEnglish {
  let complete = true;
  const words = text.normalize('NFC').split(/\s+/u).filter(Boolean).map(word => {
    const bare = word.replace(/[,.;:!?।]/gu, '');
    if (!DEVANAGARI.test(bare) && !TAMIL.test(bare)) return word;
    const hit = GLOSSARY.find(([native]) => bare.startsWith(native));
    if (hit) return hit[1];
    complete = false;
    return transliterate(bare);
  });
  return { text: words.join(' ').replace(/\s+/g, ' ').trim(), complete };
}

/** True when the text is in Devanagari or Tamil script (so a doctor may need the English). */
export const needsEnglish = (text: string | null | undefined): boolean => Boolean(text && (DEVANAGARI.test(text) || TAMIL.test(text)));
