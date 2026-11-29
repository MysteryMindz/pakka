// Loads and validates the bundled language packs. Static imports keep the packs inside the
// production build and the Docker image, matching how other seed files are loaded.
import en from '../../seed/i18n/en.json';
import hi from '../../seed/i18n/hi.json';
import ta from '../../seed/i18n/ta.json';
import { languageCodes, validatePack, type LanguageCode, type LanguagePack } from './languages';

const raw: Record<LanguageCode, unknown> = { en, hi, ta };

export const languagePacks: Record<LanguageCode, LanguagePack> = Object.fromEntries(
  languageCodes.map(code => [code, validatePack(code, raw[code])]),
) as Record<LanguageCode, LanguagePack>;

export const DEFAULT_LANGUAGE: LanguageCode = 'en';

export function packFor(code: LanguageCode): LanguagePack {
  return languagePacks[code];
}

export function allPacks(): LanguagePack[] {
  return languageCodes.map(code => languagePacks[code]);
}
