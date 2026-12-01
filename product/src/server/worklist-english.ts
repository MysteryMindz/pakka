// The doctor may not read the language a patient registered in. The worklist keeps the patient's own words (the
// record) and adds an English version, translated once and cached, when an AI provider is configured. Only in
// synthetic mode: with real patients, names and complaints never leave the server.
import { languageInfo, type LanguageCode } from '../domain/languages';
import { dataMode } from './config';
import { aiProvider } from './providers';
import type { WorklistRow } from './worklist';

const store = globalThis as unknown as { pakkaWorklistEnglish?: Map<string, string> };
const cache = () => (store.pakkaWorklistEnglish ??= new Map());
const MAX_CACHED = 1000;
const TRANSLATE_MS = 5000;

/** The language whose script the text is written in (Devanagari → Hindi, Tamil → Tamil); null for Latin text. */
export function scriptLanguage(text: string | null): LanguageCode | null {
  if (!text) return null;
  for (const info of Object.values(languageInfo)) {
    const range = info.scriptRange;
    if (range && [...text].some(char => { const code = char.codePointAt(0)!; return code >= range[0] && code <= range[1]; })) return info.code;
  }
  return null;
}

export async function withEnglish(rows: WorklistRow[]): Promise<WorklistRow[]> {
  const ai = dataMode() === 'synthetic' ? aiProvider() : null;
  if (!ai || !rows.some(row => row.language)) return rows;
  const english = async (text: string | null): Promise<string | null> => {
    const from = scriptLanguage(text);
    if (!text || !from) return null;
    const key = `${from}|${text}`;
    const known = cache().get(key);
    if (known) return known;
    const translated = await Promise.race([
      ai.translate({ text, from, to: 'en' }).catch(() => null),
      new Promise<null>(resolve => setTimeout(() => resolve(null), TRANSLATE_MS)),
    ]);
    const clean = translated?.trim();
    if (!clean || scriptLanguage(clean)) return null; // still not English: show nothing rather than a wrong label
    if (cache().size >= MAX_CACHED) cache().delete(cache().keys().next().value!);
    cache().set(key, clean);
    return clean;
  };
  return Promise.all(rows.map(async row => {
    if (!row.language) return row;
    const [name, problem] = await Promise.all([english(row.name), english(row.problem)]);
    return name || problem ? { ...row, english: { name, problem } } : row;
  }));
}
