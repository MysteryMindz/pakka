import { describe, expect, it } from 'vitest';
import demo from '../../seed/content/demo.json';
import { validate, type ContentData, type Scheme } from '../../src/domain/content';
import { matchSchemes, parseSchemeAnswers, schemeQuestionsFor, stateFromPlace, type SchemeAnswers } from '../../src/domain/schemes';

const seed = demo as unknown as ContentData;
const reviewed = (text: string) => ({ en: { text, status: 'reviewed' as const, reviewedBy: 'Desk' } });
const scheme = (partial: Partial<Scheme>): Scheme => ({
  id: 'national', name: reviewed('National scheme'), summary: reviewed('For admissions.'), documents: reviewed('Aadhaar card'),
  appliesTo: ['admission'], match: { anyOf: [{ question: 'ayushmanCard', is: 'yes' }, { question: 'age70', is: 'yes' }] },
  states: [], source: { title: 'Official site', url: 'https://example.gov.in' }, lastCheckedOn: '2026-11-30', ...partial,
});
const answers = (partial: Partial<SchemeAnswers>): SchemeAnswers =>
  ({ ayushmanCard: 'no', rationCard: 'no', state: 'OD', visitType: 'admission', age70: 'no', ...partial });
const NEVER = /\b(eligible|approved|covered|guaranteed)\b/i;

describe('scheme content (B8, S1)', () => {
  it('the shipped samples are valid, fictional, and point at official https sources', () => {
    expect(validate('schemes', seed.schemes, new Date('2026-11-30')).errors).toEqual([]);
    expect(seed.schemes.every(item => item.source.url.startsWith('https://') && /fictional demo entry/.test(item.name.en!.text))).toBe(true);
  });

  it('needs an https source, a last-checked date and real match rules; warns when stale or promising', () => {
    const now = new Date('2026-11-30');
    const bad = [scheme({ source: { title: '', url: 'http://example.org' }, lastCheckedOn: 'soon', match: { anyOf: [] }, states: ['Odisha'] })];
    expect(validate('schemes', bad, now).errors.map(issue => issue.path)).toEqual(expect.arrayContaining(
      ['0.source.title', '0.source.url', '0.lastCheckedOn', '0.match', '0.states']));
    const stale = validate('schemes', [scheme({ lastCheckedOn: '2026-06-01', summary: reviewed('Everyone is eligible.') })], now);
    expect(stale.warnings.map(issue => issue.path)).toEqual(expect.arrayContaining(['0.lastCheckedOn', '0.summary.en.text']));
    expect(validate('schemes', [], now).errors).toEqual([]); // a hospital may list none
  });
});

describe('matching (B8, S3)', () => {
  it('"might apply" only from a matching answer, for this kind of visit, with the reason from the answers', () => {
    const result = matchSchemes([scheme({})], answers({ ayushmanCard: 'yes' }), 'en');
    expect(result.mightApply).toHaveLength(1);
    expect(result.mightApply[0]).toMatchObject({ schemeId: 'national', why: { text: 'You said you have an Ayushman card.' }, source: { url: 'https://example.gov.in' } });
    expect(matchSchemes([scheme({})], answers({ age70: 'yes' }), 'en').mightApply[0].why.text).toBe('Your registered age is 70 or more.');
  });

  it('an admission-only scheme is "not for this visit" at OPD, and only when the answers match', () => {
    expect(matchSchemes([scheme({})], answers({ ayushmanCard: 'yes', visitType: 'opd' }), 'en')).toMatchObject({
      mightApply: [], notForThisVisit: [{ why: { text: 'This scheme is for admissions, not OPD visits.' } }] });
    expect(matchSchemes([scheme({})], answers({ ayushmanCard: 'not_sure', visitType: 'opd' }), 'en').notForThisVisit).toEqual([]);
  });

  it('"not sure", an unknown age or an unknown state goes to "ask the desk"; another state is left out', () => {
    expect(matchSchemes([scheme({})], answers({ ayushmanCard: 'not_sure' }), 'en').askDesk[0].why.text).toBe('You were not sure about an Ayushman card.');
    expect(matchSchemes([scheme({})], answers({ age70: null }), 'en').askDesk[0].why.text).toBe('Your age is not recorded.');
    const state = scheme({ id: 'state', states: ['TN'], match: { anyOf: [{ question: 'rationCard', is: 'yes' }] }, appliesTo: [] });
    expect(matchSchemes([state], answers({ rationCard: 'yes', state: 'OD' }), 'en')).toEqual({ mightApply: [], askDesk: [], notForThisVisit: [] });
    expect(matchSchemes([state], answers({ rationCard: 'yes', state: null }), 'en').askDesk[0].why.text)
      .toBe('You said you have a ration card. This scheme depends on your state, which is not known yet.');
    expect(matchSchemes([state], answers({ rationCard: 'yes', state: 'TN' }), 'en').mightApply).toHaveLength(1);
  });

  it('never uses the words eligible, approved, covered or guaranteed, in any language', () => {
    for (const language of ['en', 'hi', 'ta'] as const) {
      for (const partial of [{ ayushmanCard: 'yes' }, { ayushmanCard: 'not_sure' }, { age70: null }, { ayushmanCard: 'yes', visitType: 'opd' }] as Partial<SchemeAnswers>[]) {
        const result = matchSchemes([scheme({}), ...seed.schemes], answers({ ...partial, state: null }), language);
        expect(JSON.stringify(result)).not.toMatch(NEVER);
      }
    }
    expect(matchSchemes([scheme({})], answers({ ayushmanCard: 'yes' }), 'hi').mightApply[0].why).toMatchObject({ language: 'hi', draft: true });
  });
});

describe('answers (B8, S2/S4)', () => {
  it('accepts only the three asked answers; visit type and age always come from the visit', () => {
    expect(parseSchemeAnswers({ ayushmanCard: 'yes', rationCard: 'not_sure', state: 'OD' })).toEqual({ ayushmanCard: 'yes', rationCard: 'not_sure', state: 'OD' });
    expect(parseSchemeAnswers({ ayushmanCard: 'no', rationCard: 'no' }).state).toBeNull();
    expect(() => parseSchemeAnswers({ ayushmanCard: 'yes', rationCard: 'no', age70: 'yes' })).toThrow(/come from the visit/);
    expect(() => parseSchemeAnswers({ ayushmanCard: 'maybe', rationCard: 'no' })).toThrow(/ayushmanCard/);
    expect(() => parseSchemeAnswers({ ayushmanCard: 'no', rationCard: 'no', state: 'Odisha' })).toThrow(/state code/);
  });

  it('suggests the state from the registered place only when exactly one is named', () => {
    expect(stateFromPlace('Ganjam, Odisha')).toBe('OD');
    expect(stateFromPlace('तांबरम, तमिलनाडु')).toBe('TN');
    expect(stateFromPlace('Tambaram')).toBeNull();
    expect(stateFromPlace('Born in Odisha, living in Tamil Nadu')).toBeNull();
  });

  it('asks the three questions from the language pack, labelled draft only where the pack is', () => {
    expect(schemeQuestionsFor('en').map(question => question.text.text)).toEqual([
      'Do you have an Ayushman card (PM-JAY card)?', 'Do you have a ration card?', 'Which state is your home in?']);
    expect(schemeQuestionsFor('ta')[0].text).toMatchObject({ language: 'ta', draft: false });
  });
});
