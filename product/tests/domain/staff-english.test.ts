import { describe, expect, it } from 'vitest';
import { glossEnglish, needsEnglish, transliterate } from '../../src/domain/staff-english';

describe('English for staff without an AI', () => {
  it('spells Hindi and Tamil names in English letters', () => {
    expect(transliterate('सुनीता शर्मा', { capitalize: true })).toBe('Sunita Sharma');
    expect(transliterate('कमला देवी', { capitalize: true })).toBe('Kamala Devi');
    expect(transliterate('अर्जुन', { capitalize: true })).toBe('Arjun');
    expect(transliterate('முருகன்', { capitalize: true })).toBe('Murugan');
    expect(transliterate('லட்சுமி', { capitalize: true })).toBe('Latchumi');
    expect(transliterate('Ravi Kumar', { capitalize: true })).toBe('Ravi Kumar');
  });
  it('translates common complaint words and says when something is unknown', () => {
    expect(glossEnglish('बुखार और खांसी')).toEqual({ text: 'fever and cough', complete: true });
    expect(glossEnglish('இருமல்')).toEqual({ text: 'cough', complete: true });
    expect(glossEnglish('காய்ச்சல் மற்றும் தலைவலி')).toEqual({ text: 'fever and headache', complete: true });
    expect(glossEnglish('पेट में दर्द')).toEqual({ text: 'stomach in pain', complete: true });
    expect(glossEnglish('बुखार ज्यादा').complete).toBe(false);
  });
  it('knows which text needs English', () => {
    expect(needsEnglish('बुखार')).toBe(true);
    expect(needsEnglish('fever')).toBe(false);
  });
});
