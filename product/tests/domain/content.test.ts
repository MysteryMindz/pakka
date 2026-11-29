import { describe, expect, it } from 'vitest';
import demo from '../../seed/content/demo.json';
import {
  answerFromContent, checkShape, ContentShapeError, localized, missingRooms, noAnswer, resetChangedReviews,
  routeDepartment, validate, waitEstimate, type ContentData, type Department, type LocalText,
} from '../../src/domain/content';

const seed = demo as unknown as ContentData;
const reviewed = (text: string) => ({ text, status: 'reviewed' as const, reviewedBy: 'Records office' });
const draft = (text: string) => ({ text, status: 'draft' as const, reviewedBy: null });

describe('hospital content shapes and validation (C1)', () => {
  it('accepts the shipped fictional seed for every kind', () => {
    for (const kind of ['hospital', 'rooms', 'departments', 'answers'] as const) {
      expect(() => checkShape(kind, seed[kind])).not.toThrow();
      expect(validate(kind, seed[kind]).errors).toEqual([]);
    }
  });

  it('refuses malformed shapes even in a draft, with the path', () => {
    expect(() => checkShape('rooms', { id: 'x' })).toThrow(ContentShapeError);
    expect(() => checkShape('rooms', [{ id: 'opd-1', colour: 'red' }])).toThrow('0.colour: unknown field');
    expect(() => checkShape('rooms', [{ id: 'opd-1', name: { fr: draft('Salle') } }])).toThrow('0.name.fr: unsupported language');
    expect(() => checkShape('departments', [{ code: 'GM', keywords: { en: 'fever' } }])).toThrow('0.keywords.en');
    expect(() => checkShape('hospital', { name: { en: { text: 'X', status: 'approved' } } })).toThrow('name.en');
  });

  it('reports errors and warnings with dotted paths the editor can attach to fields', () => {
    const rooms = [
      { id: 'opd-14', name: { en: reviewed('Room 14') }, floor: 'Ground floor', directions: { en: reviewed('Turn left') } },
      { id: 'Bad Id', name: { en: { text: 'Room X', status: 'reviewed', reviewedBy: null } }, floor: '', directions: { en: null } },
      { id: 'opd-14', name: { en: reviewed('Copy') }, floor: 'First', directions: { en: reviewed('Up') } },
    ];
    const { errors, warnings } = validate('rooms', rooms);
    expect(errors.map(issue => issue.path)).toEqual(expect.arrayContaining([
      '1.id', '1.floor', '1.name.en.reviewedBy', '1.directions.en.text', '2.id',
    ]));
    expect(warnings).toContainEqual({ path: '0.directions.ta', message: 'No ta text: these patients see English.' });
  });

  it('needs exactly one fallback department, valid numbers and keywords unless an age rule or fallback routes it', () => {
    const departments = structuredClone(seed.departments);
    departments.find(item => item.code === 'GD')!.fallback = false;
    departments[1].avgMinutesPerPatient = 0;
    departments[1].doctorsOnDuty = 2.5;
    departments[2].keywords = { en: [] };
    departments[0].ageRule = { maxAge: 11, minAge: 2 } as never;
    const paths = validate('departments', departments).errors.map(issue => issue.path);
    expect(paths).toEqual(expect.arrayContaining(['', '1.avgMinutesPerPatient', '1.doctorsOnDuty', '2.keywords.en', '0.ageRule']));
  });

  it('warns when an answer looks like medical advice', () => {
    const answers = [{ id: 'pharmacy', questions: { en: ['pharmacy'] }, answer: { en: reviewed('Take 2 tablets twice daily at the pharmacy.') } }];
    expect(validate('answers', answers).warnings.map(issue => issue.path)).toContain('0.answer.en.text');
  });

  it('finds rooms that are not published', () => {
    expect(missingRooms('departments', seed.departments, ['demo-room-12'])).toEqual(['demo-room-14', 'demo-room-18', 'demo-room-20', 'demo-room-21',
      'demo-room-22', 'demo-room-24', 'demo-room-26', 'demo-counter-1']);
    expect(missingRooms('rooms', seed.rooms, [])).toEqual([]);
  });
});

describe('review status follows the words (C1)', () => {
  it('a changed text loses its review; unchanged text keeps it; a new review can be recorded on unchanged words', () => {
    const before = [{ id: 'opd-14', name: { en: reviewed('Room 14'), hi: reviewed('कमरा 14') }, floor: 'G', directions: { en: reviewed('Left') } }];
    const edited = structuredClone(before);
    edited[0].name.hi = reviewed('कक्ष 14');
    const stored = resetChangedReviews('rooms', edited, before);
    expect(stored[0].name.hi).toEqual({ text: 'कक्ष 14', status: 'draft', reviewedBy: null });
    expect(stored[0].name.en).toEqual(reviewed('Room 14'));

    const marked = structuredClone(stored);
    marked[0].name.hi = { text: 'कक्ष 14', status: 'reviewed', reviewedBy: 'Hindi reviewer' };
    expect(resetChangedReviews('rooms', marked, stored)[0].name.hi?.status).toBe('reviewed');
  });

  it('a brand-new entry starts as a draft even if it arrives marked reviewed', () => {
    const next = { name: { en: reviewed('New Hospital') } };
    expect(resetChangedReviews('hospital', next, { name: { en: reviewed('Old Hospital') } }).name.en.status).toBe('draft');
  });
});

describe('using published content (C6–C8)', () => {
  it('resolves text for a language, labelling drafts, with English when a language is missing', () => {
    const text: LocalText = { en: reviewed('Pharmacy'), hi: draft('फ़ार्मेसी'), ta: null };
    expect(localized(text, 'hi')).toEqual({ text: 'फ़ार्मेसी', language: 'hi', draft: true });
    expect(localized(text, 'ta')).toEqual({ text: 'Pharmacy', language: 'en', draft: false });
  });

  it('routes by age rule first, then keywords in the visit language or English, then the fallback', () => {
    const route = (problem: string, age: number, lang: 'en' | 'hi' | 'ta' = 'en') => routeDepartment(seed.departments, problem, age, lang).code;
    expect(route('Fever', 6)).toBe('PD');
    expect(route('Fever and cough', 45)).toBe('GM');
    expect(route('मुझे बुखार है', 45, 'hi')).toBe('GM');
    expect(route('கண் வலி', 30, 'ta')).toBe('OP');
    expect(route('eye pain', 30, 'ta')).toBe('OP');
    expect(route('Back pain', 45)).toBe('GD');
    // Two departments match: nobody guesses, the desk reviews it.
    expect(route('Fever and skin rash', 45)).toBe('GD');
  });

  it('has the 9 departments of the plan, routed in every language, with short words matched only whole (B3)', () => {
    expect(seed.departments.map(item => item.code)).toEqual(['PD', 'GM', 'DE', 'OP', 'DN', 'EN', 'OR', 'OG', 'GD']);
    const route = (problem: string, lang: 'en' | 'hi' | 'ta' = 'en') => routeDepartment(seed.departments, problem, 40, lang).code;
    expect(route('Pain in my ear')).toBe('EN');
    expect(route('कान में दर्द', 'hi')).toBe('EN');
    expect(route('முழங்கால் வலி', 'ta')).toBe('OR');
    expect(route('Missed periods, maybe pregnant')).toBe('OG');
    expect(route('Fever early in the morning')).toBe('GM'); // "ear" is not "early"
    expect(route('பல்வேறு பிரச்சனை', 'ta')).toBe('GD'); // "பல்" (tooth) is not "பல்வேறு" (various)
    expect(route('பல் வலி', 'ta')).toBe('DN');
    expect(route('Cough and sore throat')).toBe('GD'); // two departments: the desk decides
  });

  it('rooms say which service they hold; one room per service; warns when the lab or pharmacy has none', () => {
    expect(() => checkShape('rooms', [{ id: 'r-1', services: ['canteen'] }])).toThrow('0.services');
    const rooms = structuredClone(seed.rooms);
    rooms[0].services = ['pharmacy'];
    const pharmacy = rooms.findIndex(room => room.id === 'demo-counter-3');
    expect(validate('rooms', rooms).errors).toContainEqual({ path: `${pharmacy}.services`, message: 'pharmacy is already on room "demo-room-12"; a service belongs to one room.' });
    const none = seed.rooms.map(room => ({ ...room, services: [] }));
    expect(validate('rooms', none).warnings.map(issue => issue.message)).toEqual(expect.arrayContaining([
      'No room is marked lab: the guide will send patients to the help desk for it.',
      'No room is marked pharmacy: the guide will send patients to the help desk for it.',
    ]));
  });

  it('supports a minimum-age rule', () => {
    const departments: Department[] = [...structuredClone(seed.departments), {
      code: 'GER', name: { en: reviewed('Geriatrics') }, roomId: 'demo-room-14', avgMinutesPerPatient: 5, doctorsOnDuty: 1,
      keywords: { en: [] }, ageRule: { minAge: 60 }, fallback: false,
    }];
    expect(routeDepartment(departments, 'Fever', 72).code).toBe('GER');
    expect(routeDepartment(departments, 'Fever', 59).code).toBe('GM');
  });

  it('answers only clearly matched, non-clinical questions', () => {
    expect(answerFromContent(seed.answers, 'Where is the pharmacy?', 'en')).toMatchObject({ kind: 'found', entry: { id: 'pharmacy' } });
    expect(answerFromContent(seed.answers, 'pharmacy kahan hai', 'hi')).toMatchObject({ kind: 'found', entry: { id: 'pharmacy' } });
    expect(answerFromContent(seed.answers, 'What dose of paracetamol should I take?', 'en').kind).toBe('unknown');
    expect(answerFromContent(seed.answers, 'Where is the toilet and the pharmacy?', 'en').kind).toBe('unknown');
    expect(answerFromContent(seed.answers, 'Where is parking?', 'en').kind).toBe('unknown');
  });

  it('the no-answer reply points to the published help desk and is labelled draft in an unreviewed language', () => {
    expect(noAnswer(seed.hospital.helpDesk, 'en')).toEqual({ text: 'I do not have that information. Please ask the help desk: Demo Counter 1 near the main entrance', language: 'en', draft: false });
    expect(noAnswer(seed.hospital.helpDesk, 'hi')).toMatchObject({ language: 'hi', draft: true });
  });

  it('estimates the wait from the published department and never when no doctor is on duty', () => {
    const gm = seed.departments.find(item => item.code === 'GM')!;
    expect(waitEstimate(3, gm)).toEqual({ minutes: 6, basis: '3 ahead · 2 doctors · about 4 min each' });
    expect(waitEstimate(0, gm)?.minutes).toBe(0);
    expect(waitEstimate(3, { ...gm, doctorsOnDuty: 0 })).toBeNull();
  });
});
