'use client';

import { useCallback, useEffect, useState } from 'react';
import { getI18n, getLanguages, type I18nPack, type LanguageCode, type LanguageInfo } from './api';

const storageKey = 'pakka.language';
const packCache = new Map<LanguageCode, I18nPack>();

export interface LanguageState {
  languages: LanguageInfo[];
  code: LanguageCode | null;
  info: LanguageInfo | null;
  /** The UI pack for `code` (the previous one while a new one loads); null before the first load. */
  pack: I18nPack | null;
  error: string | null;
  setCode: (code: LanguageCode) => void;
  infoFor: (code: LanguageCode) => LanguageInfo | null;
}

/** One UI pack by code (cached), e.g. the playback language's pack for clinical labels. */
export function usePack(code: LanguageCode | null): I18nPack | null {
  const [pack, setPack] = useState<I18nPack | null>(code ? packCache.get(code) ?? null : null);
  useEffect(() => {
    if (!code) { setPack(null); return; }
    const cached = packCache.get(code);
    if (cached) { setPack(cached); return; }
    let live = true;
    getI18n(code).then(result => { packCache.set(code, result); if (live) setPack(result); }).catch(() => { if (live) setPack(null); });
    return () => { live = false; };
  }, [code]);
  return pack && pack.code === code ? pack : null;
}

/** The language list from GET /api/languages, the remembered choice, and its UI text from GET /api/i18n/[code]. */
export function useLanguage(): LanguageState {
  const [languages, setLanguages] = useState<LanguageInfo[]>([]);
  const [code, setCodeState] = useState<LanguageCode | null>(null);
  const [pack, setPack] = useState<I18nPack | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    getLanguages().then(result => {
      if (!live) return;
      setLanguages(result.languages);
      let saved: string | null = null;
      try { saved = window.localStorage.getItem(storageKey); } catch { /* private mode */ }
      const known = result.languages.some(language => language.code === saved);
      setCodeState(known ? saved : result.default);
    }).catch(() => { if (live) setError('Could not load languages.'); });
    return () => { live = false; };
  }, []);

  useEffect(() => {
    if (!code) return;
    let live = true;
    const cached = packCache.get(code);
    if (cached) { setPack(cached); return; }
    getI18n(code).then(result => {
      packCache.set(code, result);
      if (live) setPack(result);
    }).catch(() => { if (live) setError('Could not load the text for this language.'); });
    return () => { live = false; };
  }, [code]);

  const setCode = useCallback((next: LanguageCode) => {
    setCodeState(next);
    try { window.localStorage.setItem(storageKey, next); } catch { /* private mode */ }
  }, []);

  useEffect(() => {
    const tag = languages.find(language => language.code === code)?.bcp47;
    if (tag) document.documentElement.lang = tag;
  }, [code, languages]);

  const infoFor = useCallback((target: LanguageCode) => languages.find(language => language.code === target) ?? null, [languages]);
  const info = code ? infoFor(code) : null;
  // While a new pack loads (~100 ms) the previous one stays on screen instead of a loading flash.
  return { languages, code, info, pack, error, setCode, infoFor };
}
