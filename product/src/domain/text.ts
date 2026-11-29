// Small text helpers shared by language detection and parsing. Pure; no I/O.

const digitZeros = [0x0966, 0x09e6, 0x0a66, 0x0ae6, 0x0b66, 0x0be6, 0x0c66, 0x0ce6, 0x0d66];

/** Converts digits written in any Indian script to ASCII digits. */
export function asciiDigits(text: string): string {
  let out = '';
  for (const char of text) {
    const code = char.codePointAt(0)!;
    const zero = digitZeros.find(base => code >= base && code <= base + 9);
    out += zero === undefined ? char : String(code - zero);
  }
  return out;
}

/**
 * Lower case, NFC, straight apostrophes, ASCII digits, punctuation → space, single spaces.
 * Letters and combining marks of every script are kept (Indic vowel signs are marks).
 */
export function normalizeText(text: string): string {
  return asciiDigits(text.normalize('NFC'))
    .toLowerCase()
    .replace(/[‘’ʼ`]/g, "'")
    .replace(/[^\p{L}\p{M}\p{N}' ]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokens(text: string): string[] {
  const normal = normalizeText(text);
  return normal ? normal.split(' ') : [];
}

/**
 * True when `phrase` occurs at a word start in `text` (both normalised). Allowing any ending
 * keeps agglutinative suffixes (Tamil "வலிக்குது" still contains "வலி").
 */
export function containsPhrase(text: string, phrase: string): boolean {
  const normalPhrase = normalizeText(phrase);
  if (!normalPhrase) return false;
  return ` ${normalizeText(text)}`.includes(` ${normalPhrase}`);
}

/** True when `phrase` occurs as whole words (no suffix allowed). */
export function containsWords(text: string, phrase: string): boolean {
  const normalPhrase = normalizeText(phrase);
  if (!normalPhrase) return false;
  return ` ${normalizeText(text)} `.includes(` ${normalPhrase} `);
}
