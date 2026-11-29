// Per-sentence language detection and the switch rule from the Round 2 plan (B1).
// Detection is advisory: the patient's explicit choice always wins, and a switch never drops fields.
import { allPacks } from './language-packs';
import { languageCodes, languageInfo, type LanguageCode } from './languages';
import { containsPhrase, containsWords, normalizeText, tokens } from './text';

export interface Detection {
  language: LanguageCode | null;
  confident: boolean;
}

const englishFunctionWords = new Set([
  'i', 'my', 'me', 'am', 'is', 'are', 'was', 'have', 'has', 'had', 'the', 'a', 'an', 'and', 'for', 'of', 'to',
  'in', 'from', 'with', 'since', 'it', 'this', 'that', 'what', 'where', 'please', 'not', 'no', 'yes',
]);

function scriptCounts(text: string): { latin: number; byLanguage: Map<LanguageCode, number> } {
  const byLanguage = new Map<LanguageCode, number>();
  let latin = 0;
  for (const char of text) {
    if (!/\p{L}|\p{M}/u.test(char)) continue;
    const code = char.codePointAt(0)!;
    if (/\p{Script=Latin}/u.test(char)) { latin += 1; continue; }
    const match = languageCodes.find(item => {
      const range = languageInfo[item].scriptRange;
      return range !== null && code >= range[0] && code <= range[1];
    });
    if (match) byLanguage.set(match, (byLanguage.get(match) ?? 0) + 1);
  }
  return { latin, byLanguage };
}

/** Detects the language of one sentence from its script and, for Latin text, from marker words. */
export function detectLanguage(text: string, sttHint: LanguageCode | null = null): Detection {
  const { latin, byLanguage } = scriptCounts(text);
  const indic = [...byLanguage.entries()].sort((a, b) => b[1] - a[1]);
  const indicTotal = indic.reduce((sum, [, count]) => sum + count, 0);
  const letters = latin + indicTotal;
  if (letters === 0) return { language: null, confident: false };

  if (indicTotal > latin) {
    const [language, count] = indic[0];
    return { language, confident: count / letters >= 0.6 };
  }

  // Latin script: romanised Indian language (Hinglish, Tanglish) or English.
  const words = tokens(text);
  const markerScores = allPacks()
    .filter(pack => pack.latinMarkers.length > 0)
    .map(pack => ({ code: pack.code, score: words.filter(word => pack.latinMarkers.includes(word)).length }))
    .sort((a, b) => b.score - a.score);
  if (markerScores[0] && markerScores[0].score >= 2) return { language: markerScores[0].code, confident: true };
  // Indian speakers often mix English health words ("fever and cough") into their own language,
  // so English needs two or more function words ("I have…", "for three days") to count as confident.
  const english = words.filter(word => englishFunctionWords.has(word)).length;
  if (english >= 1 && (markerScores[0]?.score ?? 0) === 0) return { language: 'en', confident: english >= 2 };
  if (sttHint) return { language: sttHint, confident: false };
  return { language: markerScores[0]?.score ? markerScores[0].code : null, confident: false };
}

/**
 * An explicit request such as "Hindi mein bolo", "tamil la pesunga" or just "हिंदी".
 * A one-word phrase must be the whole sentence, so a name or place ("Tamil Nadu", "Tamil Selvan")
 * never switches the language; multi-word phrases may sit inside a short sentence.
 */
export function explicitLanguageRequest(text: string): LanguageCode | null {
  const normal = normalizeText(text);
  const wordCount = tokens(text).length;
  if (!normal || wordCount > 6) return null;
  for (const pack of allPacks()) {
    for (const phrase of pack.switchPhrases) {
      const normalPhrase = normalizeText(phrase);
      if (normal === normalPhrase) return pack.code;
      if (normalPhrase.includes(' ') && containsWords(normal, normalPhrase)) return pack.code;
    }
  }
  return null;
}

export interface LanguageDecision {
  language: LanguageCode;
  switched: boolean;
  /** The sentence was only a request to change language; it carries no form answer. */
  requestOnly: boolean;
  /** Best guess of the language this sentence was spoken in (for the per-field record). */
  spoken: LanguageCode;
}

const MIN_WORDS_TO_SWITCH = 3;

/** Applies the switch rule: explicit request → switch now; otherwise only a confident sentence of ≥3 words. */
export function decideLanguage(current: LanguageCode, text: string, sttHint: LanguageCode | null = null): LanguageDecision {
  const requested = explicitLanguageRequest(text);
  if (requested) return { language: requested, switched: requested !== current, requestOnly: true, spoken: requested };
  const detection = detectLanguage(text, sttHint);
  const spoken = detection.language ?? current;
  if (detection.language && detection.confident && detection.language !== current && tokens(text).length >= MIN_WORDS_TO_SWITCH) {
    return { language: detection.language, switched: true, requestOnly: false, spoken };
  }
  return { language: current, switched: false, requestOnly: false, spoken };
}

/** A limited phrase check across every pack, whatever language is selected. Not triage. */
export function findDangerPhrase(text: string): { language: LanguageCode; phrase: string } | null {
  for (const pack of allPacks()) {
    const phrase = pack.danger.find(item => containsPhrase(text, item));
    if (phrase) return { language: pack.code, phrase };
  }
  return null;
}
