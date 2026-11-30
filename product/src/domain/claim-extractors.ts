import { extractImplantSize, type ImplantSizeProposal } from './implant-extract';

/** Named, reviewed adapters only. Rule JSON may select one of these names; it can never contain executable code. */
export type ClaimValueAdapterId = 'implant_size_v1' | 'eye_side_v1' | 'iol_power_v1' | 'delivery_mode_v1' | 'birth_weight_v1';
export interface ClaimValueProposal { value: string; source: string; }

interface ClaimValueAdapter {
  extract(text: string): ClaimValueProposal | null;
  canonicalize(value: string): string | null;
}

/** Both dimensions and the unit must be explicit. */
export function canonicalImplantSize(value: string): string | null {
  const match = /^(\d(?:\.\d+)?)\s*(?:×|x|by)\s*(\d{1,2}(?:\.\d+)?)\s*mm$/i.exec(value.trim());
  return match ? `${match[1]} × ${match[2]} mm` : null;
}

// ---- Shared rules for every extractor below ----
// These deliberately narrow extractors are for synthetic demo wording. They are not clinical NLP and never turn a
// match into a confirmed fact: the doctor reviews and confirms every proposal.
const uncertainOrNegated = /\b(no|not|without|didn't|wasn't|isn't|maybe|perhaps|possibly|probably|unclear|unsure|approximately|about|around|roughly)\b/i;
const AMBIGUOUS = Symbol('ambiguous');
type Found = string | null | typeof AMBIGUOUS;

/**
 * One explicit value or nothing. A sentence with doubt or negation is ignored; a sentence that states two different
 * values is ambiguous; and if two sentences state different values, nothing is proposed.
 */
function singleExplicit(text: string, find: (sentence: string) => Found): ClaimValueProposal | null {
  let found: ClaimValueProposal | null = null;
  // Split at sentence ends only (a full stop followed by a space or the end), never inside a decimal such as 21.5.
  for (const raw of text.split(/(?<=[.!?])\s+|\n+/)) {
    const sentence = raw.trim();
    if (!sentence || uncertainOrNegated.test(sentence)) continue;
    const value = find(sentence);
    if (value === null) continue;
    if (value === AMBIGUOUS || (found && found.value !== value)) return null;
    found ??= { value, source: sentence };
  }
  return found;
}

// ---- Operated eye: "left eye" or "right eye", said outright ----
export function canonicalEyeSide(value: string): string | null {
  const match = /^(left|right)(?:\s+eye)?$/i.exec(value.trim());
  return match ? `${match[1].charAt(0).toUpperCase()}${match[1].slice(1).toLowerCase()} eye` : null;
}
function findEyeSide(sentence: string): Found {
  const left = /\bleft\s+eye\b/i.test(sentence);
  const right = /\bright\s+eye\b/i.test(sentence);
  if (left && right) return AMBIGUOUS;
  return left ? 'Left eye' : right ? 'Right eye' : null;
}

// ---- Intraocular lens power: a number with an explicit dioptre unit, in 0.5 D steps from 0 to 40 ----
export function canonicalIolPower(value: string): string | null {
  const match = /^\+?(\d{1,2}(?:\.\d{1,2})?)\s*(?:d|dioptres?|diopters?)$/i.exec(value.trim());
  if (!match) return null;
  const power = Number(match[1]);
  if (!(power >= 0 && power <= 40) || Math.round(power * 2) !== power * 2) return null;
  return `${power.toFixed(1)} D`;
}
function findIolPower(sentence: string): Found {
  if (!/\b(lens|iol|intraocular)\b/i.test(sentence)) return null;
  const matches = [...sentence.matchAll(/\+?(\d{1,2}(?:\.\d{1,2})?)\s*(?:d|dioptres?|diopters?)\b/gi)].map(match => canonicalIolPower(match[0]));
  if (!matches.length) return null;
  if (matches.some(value => value === null) || new Set(matches).size > 1) return AMBIGUOUS;
  return matches[0];
}

// ---- Delivery mode: vaginal or caesarean, said outright ----
export function canonicalDeliveryMode(value: string): string | null {
  const text = value.trim();
  if (/^(c(?:a)?esarean(?:\s+section)?|c-?section|lscs)$/i.test(text)) return 'Caesarean';
  if (/^(vaginal|normal vaginal|vaginal delivery|normal vaginal delivery)$/i.test(text)) return 'Vaginal';
  return null;
}
function findDeliveryMode(sentence: string): Found {
  if (!/\b(deliver(?:ed|y)|born|birth|section|lscs)\b/i.test(sentence)) return null;
  const caesarean = /\b(c(?:a)?esarean|c-?section|lscs)\b/i.test(sentence);
  const vaginal = /\bvaginal(?:ly)?\b/i.test(sentence);
  if (caesarean && vaginal) return AMBIGUOUS;
  return caesarean ? 'Caesarean' : vaginal ? 'Vaginal' : null;
}

// ---- Birth weight: grams or kilograms with the unit said; stored as whole grams (an exact unit change, no rounding guess) ----
function grams(amount: string, unit: string): number | null {
  if (/^(g|gm|gms|grams?)$/i.test(unit)) return /^\d{3,4}$/.test(amount) ? Number(amount) : null;
  if (/^(kg|kgs|kilograms?|kilos?)$/i.test(unit)) return /^\d(?:\.\d{1,3})?$/.test(amount) ? Math.round(Number(amount) * 1000) : null;
  return null;
}
export function canonicalBirthWeight(value: string): string | null {
  const match = /^(\d+(?:\.\d+)?)\s*([a-z]+)$/i.exec(value.trim());
  const weight = match ? grams(match[1], match[2]) : null;
  return weight !== null && weight >= 300 && weight <= 6500 ? `${weight} g` : null;
}
function findBirthWeight(sentence: string): Found {
  if (!/\b(weigh(?:s|ed|ing)?|weight|baby|newborn)\b/i.test(sentence)) return null;
  const matches = [...sentence.matchAll(/(\d+(?:\.\d+)?)\s*(g|gm|gms|grams?|kg|kgs|kilograms?|kilos?)\b/gi)].map(match => canonicalBirthWeight(`${match[1]} ${match[2]}`));
  if (!matches.length) return null;
  if (matches.some(value => value === null) || new Set(matches).size > 1) return AMBIGUOUS;
  return matches[0];
}

const adapters: Record<ClaimValueAdapterId, ClaimValueAdapter> = {
  implant_size_v1: {
    extract: (text: string): ImplantSizeProposal | null => extractImplantSize(text),
    canonicalize: canonicalImplantSize,
  },
  eye_side_v1: { extract: text => singleExplicit(text, findEyeSide), canonicalize: canonicalEyeSide },
  iol_power_v1: { extract: text => singleExplicit(text, findIolPower), canonicalize: canonicalIolPower },
  delivery_mode_v1: { extract: text => singleExplicit(text, findDeliveryMode), canonicalize: canonicalDeliveryMode },
  birth_weight_v1: { extract: text => singleExplicit(text, findBirthWeight), canonicalize: canonicalBirthWeight },
};

export function isClaimValueAdapterId(value: unknown): value is ClaimValueAdapterId {
  return typeof value === 'string' && Object.hasOwn(adapters, value);
}

export function extractClaimValue(id: ClaimValueAdapterId, text: string): ClaimValueProposal | null {
  return adapters[id].extract(text);
}

export function canonicalClaimValue(id: ClaimValueAdapterId, value: string): string | null {
  return adapters[id].canonicalize(value);
}
