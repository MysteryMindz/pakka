import { describe, expect, it } from 'vitest';
import en from '../../seed/i18n/en.json';
import { playbackLanguage } from '../../src/domain/care-plan-view';
import { allPacks, packFor } from '../../src/domain/language-packs';
import { decideLanguage, detectLanguage, explicitLanguageRequest, findDangerPhrase } from '../../src/domain/language';
import { languageCodes, uiKeys, validatePack } from '../../src/domain/languages';

describe('language packs', () => {
  it('ships a valid pack with every UI key for each prototype language', () => {
    expect(languageCodes).toEqual(['en', 'hi', 'ta']);
    for (const pack of allPacks()) {
      for (const key of uiKeys) expect(pack.ui[key].length).toBeGreaterThan(0);
      expect(pack.ui.switchedTo).toContain('{language}');
      expect(pack.ui.filledCount).toContain('{filled}');
      expect(pack.ui.filledCount).toContain('{total}');
      expect(pack.ui.newWordsFor).toContain('{field}');
    }
  });

  it('records who reviewed each pack', () => {
    expect(packFor('en').status).toBe('reviewed');
    expect(packFor('hi')).toMatchObject({ status: 'reviewed', reviewedBy: 'Pakka team (fluent Hindi and Tamil speakers)' });
    expect(packFor('ta')).toMatchObject({ status: 'reviewed', reviewedBy: 'Pakka team (fluent Hindi and Tamil speakers)' });
  });

  it('keeps care-plan playback in English until a language has its own instruction sentences', () => {
    expect(playbackLanguage('en')).toMatchObject({ language: 'en', languageStatus: 'reviewed', notice: null });
    expect(playbackLanguage('hi')).toMatchObject({ language: 'en', languageStatus: 'awaiting_review',
      notice: 'Medicine instructions are in English for now: Hindi instructions are not written yet.' });
  });

  it('rejects a pack with a missing key or an unsigned review', () => {
    const missing = structuredClone(en) as Record<string, unknown>;
    delete (missing.ui as Record<string, unknown>).send;
    expect(() => validatePack('en', missing)).toThrow(/ui\.send/);
    expect(() => validatePack('en', { ...en, reviewedBy: null })).toThrow(/reviewedBy/);
    expect(() => validatePack('en', { ...en, readbackTemplate: '{name} only' })).toThrow(/readbackTemplate/);
  });

  it('rejects a translation that drops a placeholder the screen fills in', () => {
    const dropped = structuredClone(en) as { ui: Record<string, string> };
    dropped.ui.tokenEstimate = 'Estimated wait: a few minutes';
    expect(() => validatePack('en', dropped)).toThrow(/ui\.tokenEstimate slot \{minutes\}/);
    for (const code of ['en', 'hi', 'ta'] as const) {
      expect(packFor(code).ui.tokenGoNow).toContain('{room}');
      expect(packFor(code).ui.myVisitsToken).toContain('{token}');
    }
  });
});

describe('language detection and the switch rule', () => {
  it('detects script languages and romanised Hindi', () => {
    expect(detectLanguage('मुझे तीन दिन से बुखार है')).toEqual({ language: 'hi', confident: true });
    expect(detectLanguage('எனக்கு மூன்று நாளா காய்ச்சல்')).toEqual({ language: 'ta', confident: true });
    expect(detectLanguage('mujhe bukhar hai')).toEqual({ language: 'hi', confident: true });
    expect(detectLanguage('I have fever for three days')).toEqual({ language: 'en', confident: true });
    expect(detectLanguage('98410 23456').language).toBeNull();
  });

  it('switches at once on an explicit request, and keeps names and places from switching', () => {
    expect(decideLanguage('ta', 'Hindi mein bolo')).toMatchObject({ language: 'hi', switched: true, requestOnly: true });
    expect(decideLanguage('en', 'தமிழில் பேசுங்கள்')).toMatchObject({ language: 'ta', switched: true, requestOnly: true });
    expect(explicitLanguageRequest('Chennai, Tamil Nadu')).toBeNull();
    expect(explicitLanguageRequest('Tamil Selvan')).toBeNull();
  });

  it('switches on a confident sentence of three or more words, never on a short reply', () => {
    expect(decideLanguage('en', 'मुझे तीन दिन से बुखार है')).toMatchObject({ language: 'hi', switched: true, requestOnly: false });
    expect(decideLanguage('ta', 'ok')).toMatchObject({ language: 'ta', switched: false });
    expect(decideLanguage('hi', 'हाँ')).toMatchObject({ language: 'hi', switched: false });
    expect(decideLanguage('hi', 'Ramesh Nayak')).toMatchObject({ language: 'hi', switched: false });
    // Mixed-in English health words don't flip the form; a full English sentence does.
    expect(decideLanguage('ta', 'fever and cough')).toMatchObject({ language: 'ta', switched: false });
    expect(decideLanguage('ta', 'I have had fever for three days')).toMatchObject({ language: 'en', switched: true });
  });

  it('flags danger phrases in any prototype language, whatever language is selected', () => {
    expect(findDangerPhrase('I have chest pain')?.language).toBe('en');
    expect(findDangerPhrase('मेरे सीने में दर्द है')?.language).toBe('hi');
    expect(findDangerPhrase('எனக்கு நெஞ்சு வலிக்குது')?.language).toBe('ta');
    for (const ordinary of ['Fever and body pain', 'सिर दर्द दो दिन से', 'இருமல் மூன்று நாளா', 'Headache for 2 days']) {
      expect(findDangerPhrase(ordinary)).toBeNull();
    }
  });
});
