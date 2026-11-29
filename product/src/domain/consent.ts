// Registration consent texts (docs/api-contract-auth.md A7). Wording is a draft until the hospital's
// legal or data-protection officer approves it; only approved text may be used with real patients.
import en from '../../seed/consent/en.json';
import hi from '../../seed/consent/hi.json';
import ta from '../../seed/consent/ta.json';
import { languageCodes, type LanguageCode } from './languages';

export interface ConsentText {
  version: string;
  language: LanguageCode;
  status: 'draft' | 'approved';
  approvedBy: string | null;
  title: string;
  sections: { heading: string; text: string }[];
  acceptLabel: string;
  declineLabel: string;
  declinedText: string;
}

export interface ConsentChoice { version: string; language: LanguageCode; accepted: boolean; }

const REQUIRED_SECTIONS = 4;

function validate(code: LanguageCode, data: unknown): ConsentText {
  const text = data as ConsentText;
  const ok = text && text.language === code && /^\d{4}-\d{2}-\d{2}$/.test(text.version)
    && (text.status === 'draft' || (text.status === 'approved' && typeof text.approvedBy === 'string' && text.approvedBy.length > 0))
    && Array.isArray(text.sections) && text.sections.length === REQUIRED_SECTIONS
    && text.sections.every(section => section.heading?.trim() && section.text?.trim())
    && [text.title, text.acceptLabel, text.declineLabel, text.declinedText].every(value => typeof value === 'string' && value.trim());
  if (!ok) throw new Error(`Consent text ${code} is incomplete or its approval is unsigned`);
  return text;
}

const raw: Record<LanguageCode, unknown> = { en, hi, ta };
export const consentTexts: Record<LanguageCode, ConsentText> = Object.fromEntries(
  languageCodes.map(code => [code, validate(code, raw[code])]),
) as Record<LanguageCode, ConsentText>;

/** Text for reading aloud (the desk or the browser voice). */
export function spokenConsent(text: ConsentText): string {
  return [text.title, ...text.sections.flatMap(section => [section.heading, section.text])].join('. ').replace(/\.\./g, '.');
}

/** Throws unless the patient accepted the current version of the consent text in that language. */
export function checkConsent(choice: unknown, dataMode: 'synthetic' | 'real'): ConsentChoice {
  const value = choice as Partial<ConsentChoice> | null | undefined;
  if (!value || typeof value !== 'object') throw new ConsentRequired('Consent is required before registration starts.');
  if (typeof value.language !== 'string' || !(languageCodes as readonly string[]).includes(value.language)) throw new ConsentRequired('Consent language is not supported.');
  const text = consentTexts[value.language as LanguageCode];
  if (value.version !== text.version) throw new ConsentRequired('The consent text has changed. Please read the current version.');
  if (value.accepted !== true) throw new ConsentRequired('Registration needs your consent. The desk can help you in person.');
  if (dataMode === 'real' && text.status !== 'approved') throw new ConsentRequired('This consent text has not been approved by the hospital yet.');
  return { version: value.version, language: value.language as LanguageCode, accepted: true };
}

export class ConsentRequired extends Error {
  constructor(message: string) { super(message); this.name = 'ConsentRequired'; }
}
