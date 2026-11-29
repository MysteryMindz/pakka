import { describe, expect, it } from 'vitest';
import demo from '../../seed/content/demo.json';
import { parseCareSentence, type CareItem } from '../../src/domain/care-plan';
import type { ContentData } from '../../src/domain/content';
import { buildGuide, guideIntent, serviceForTest, whereNow, type GuideInput } from '../../src/domain/guide';

const seed = demo as unknown as ContentData;
const items = (...sentences: string[]): CareItem[] => sentences.flatMap(sentence => parseCareSentence(sentence));
const input = (partial: Partial<GuideInput>): GuideInput => ({
  status: 'ready', planRevision: 7, rooms: seed.rooms, helpDesk: seed.hospital.helpDesk, fictional: true, language: 'en', done: new Map(),
  items: items('CBC and chest x-ray today', 'Paracetamol 650 mg one tablet three times a day after food for 3 days', 'Review after 5 days in Room 14'),
  ...partial,
});

describe('hospital guide steps (B4, G2)', () => {
  it('sends each test to its service room', () => {
    expect(['CBC', 'urine routine', 'dengue NS1', 'chest x-ray', 'X ray', 'USG abdomen', 'CT head', 'ECG', 'echo'].map(serviceForTest))
      .toEqual(['lab', 'lab', 'lab', 'xray', 'xray', 'scan', 'scan', 'ecg', 'ecg']);
  });

  it('orders tests by service, then the pharmacy, then the follow-up, from the doctor\'s own words', () => {
    const guide = buildGuide(input({}));
    expect(guide).toMatchObject({ status: 'ready', planRevision: 7, current: 'test-lab', complete: false, message: null });
    expect(guide.steps.map(step => step.id)).toEqual(['test-lab', 'test-xray', 'pharmacy', 'followup']);
    expect(guide.steps[0]).toMatchObject({ tests: [{ name: 'CBC', when: 'today' }], room: { roomId: 'demo-room-104', floor: 'First floor' },
      instruction: { text: 'Go to Demo Room 104 (laboratory) for: CBC.', language: 'en', draft: false } });
    expect(guide.steps[1]).toMatchObject({ tests: [{ name: 'chest x-ray' }], room: { roomId: 'demo-room-6' } });
    expect(guide.steps[3]).toMatchObject({ doctorWords: ['Review after 5 days in Room 14'], room: null });
  });

  it('never names a medicine or dose in the pharmacy step', () => {
    const pharmacy = buildGuide(input({})).steps.find(step => step.id === 'pharmacy')!;
    expect(pharmacy.instruction.text).toBe('Collect your medicines at Demo Counter 3 (pharmacy).');
    expect(JSON.stringify(pharmacy)).not.toMatch(/paracetamol|650|tablet/i);
  });

  it('has no step the doctor did not give, and uses the help desk when no room holds a service', () => {
    const onlyMedicine = buildGuide(input({ items: items('Cetirizine 10 mg once daily for 5 days') }));
    expect(onlyMedicine.steps.map(step => step.id)).toEqual(['pharmacy']);
    const noServiceRooms = buildGuide(input({ rooms: seed.rooms.map(room => ({ ...room, services: [] })) }));
    expect(noServiceRooms.steps[0]).toMatchObject({ room: null,
      instruction: { text: 'Ask at the help desk (Demo Counter 1 near the main entrance) where to go for: CBC.' } });
  });

  it('shows no steps unless the plan is published and current', () => {
    expect(buildGuide(input({ status: 'stale' }))).toMatchObject({ steps: [], planRevision: null, message: { text: expect.stringContaining('updating your plan') } });
    expect(buildGuide(input({ status: 'not_published', language: 'hi' }))).toMatchObject({ steps: [], message: { language: 'hi', draft: true } });
  });

  it('tracks done steps in any order and finishes when all are done', () => {
    const partly = buildGuide(input({ done: new Map([['test-lab', '2026-11-29T05:00:00.000Z']]) }));
    expect(partly.current).toBe('test-xray');
    expect(partly.steps[0]).toMatchObject({ done: true, doneAt: '2026-11-29T05:00:00.000Z' });
    const skipped = buildGuide(input({ done: new Map([['pharmacy', 'x']]) }));
    expect(skipped.current).toBe('test-lab');
    const all = buildGuide(input({ done: new Map(['test-lab', 'test-xray', 'pharmacy', 'followup'].map(id => [id, 'x'])) }));
    expect(all).toMatchObject({ current: null, complete: true, message: { text: 'You have finished all steps for today.' } });
    expect(whereNow(all).text).toBe('You have finished all steps for today.');
  });

  it('labels Hindi and Tamil guide sentences as drafts, keeping test names as the doctor said them', () => {
    const guide = buildGuide(input({ language: 'ta' }));
    expect(guide.steps[0].instruction).toMatchObject({ language: 'ta', draft: true, text: expect.stringContaining('CBC') });
    expect(whereNow(guide)).toMatchObject({ language: 'ta', draft: true, text: expect.stringContaining('First floor') });
  });
});

describe('talking to the guide (G4)', () => {
  it('understands "done" and "where now" in each language, and never guesses between them', () => {
    expect(guideIntent("I'm done", 'en')).toBe('done');
    expect(guideIntent('Where do I go now?', 'en')).toBe('where_now');
    expect(guideIntent('मेरा हो गया', 'hi')).toBe('done');
    expect(guideIntent('अब कहाँ जाना है', 'hi')).toBe('where_now');
    expect(guideIntent('முடிஞ்சது', 'ta')).toBe('done');
    expect(guideIntent('இப்போ எங்கே போகணும்', 'ta')).toBe('where_now');
    expect(guideIntent('done, where next?', 'en')).toBe('unknown');
    expect(guideIntent('hello', 'en')).toBe('unknown');
    expect(guideIntent('I have chest pain', 'en')).toBe('danger');
  });
});
