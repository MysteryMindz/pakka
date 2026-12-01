import { describe, expect, it } from 'vitest';
import { roundsCommand } from '../../src/app/(demo)/doctor/rounds/rounds';
import { doseSlots, saysTaken } from '../../src/components/care/MedicineReminders';
import { followupSummary, readFollowupAnswer } from '../../src/domain/followup-call';
import { formHelp, isFormQuestion } from '../../src/domain/form-help';
import { medicineSentence } from '../../src/domain/medicine-sentences';
import type { MedicineItem } from '../../src/domain/care-plan';

const paracetamol: MedicineItem = { type: 'medicine', name: 'Paracetamol', strength: '650 mg', dose: { count: 1, form: 'tablet' }, timesPerDay: 3, schedule: null,
  mealTiming: 'after food', duration: { count: 5, unit: 'day' }, unparsed: [], exactText: 'Paracetamol 650 mg one tablet three times a day after food for five days' };

describe('medicine sentences in Hindi and Tamil (draft templates)', () => {
  it('keeps the name and strength exactly, and says dose, times, food and days', () => {
    expect(medicineSentence(paracetamol, 'hi')).toBe('Paracetamol 650 mg: एक गोली, दिन में तीन बार, खाने के बाद, पाँच दिन तक लें।');
    expect(medicineSentence(paracetamol, 'ta')).toBe('Paracetamol 650 mg: ஒரு மாத்திரை, நாளொன்றுக்கு மூன்று முறை, உணவுக்குப் பின், ஐந்து நாட்கள் வரை எடுத்துக்கொள்ளவும்.');
    expect(medicineSentence(paracetamol, 'en')).toBeNull();
    expect(medicineSentence({ ...paracetamol, timesPerDay: null }, 'hi')).toBeNull();
  });
});

describe('form help', () => {
  const fields = [{ id: 'kin_name', kind: 'person_name', label: { en: 'Name' } }, { id: 'allergies', kind: 'allergy', label: { en: 'Allergies' } }];
  it('knows a question about the form from an answer', () => {
    for (const words of ['next of kin ka matlab kya hai?', 'what does allergy mean', 'இது என்ன?', 'samajh nahi aaya']) expect(isFormQuestion(words), words).toBe(true);
    for (const words of ['my son Arjun, 9841023456', 'no allergies', 'penicillin']) expect(isFormQuestion(words), words).toBe(false);
  });
  it('explains the field named, in the patient’s language, as a draft outside English', () => {
    expect(formHelp('next of kin ka matlab kya hai?', 'hi', fields, null)).toMatchObject({ fieldId: 'kin_name', language: 'hi', draft: true });
    expect(formHelp('what does that mean', 'en', fields, 'allergies').text).toMatch(/^An allergy is/);
  });
});

describe('follow-up call answers', () => {
  it('reads answers by rules and never guesses', () => {
    expect(readFollowupAnswer('medicines', 'haan, le raha hoon').flag).toBe('ok');
    expect(readFollowupAnswer('medicines', 'no, I stopped').flag).toBe('attention');
    expect(readFollowupAnswer('symptoms', 'no, nothing').flag).toBe('ok');
    expect(readFollowupAnswer('symptoms', 'thoda bukhar hai').flag).toBe('attention');
    expect(readFollowupAnswer('symptoms', 'I have chest pain').flag).toBe('urgent');
  });
  it('summarises with the patient’s own words', () => {
    const summary = followupSummary('IPD-001', [{ question: 'medicines', exactText: 'yes' }, { question: 'symptoms', exactText: 'thoda bukhar hai' }]);
    expect(summary.title).toBe('Follow-up call IPD-001: needs a call back');
    expect(summary.message).toContain('“thoda bukhar hai”');
  });
});

describe('rounds and medicine reminders', () => {
  it('hears rounds commands in three languages', () => {
    expect(roundsCommand('next')).toBe('next');
    expect(roundsCommand('agla patient')).toBe('next');
    expect(roundsCommand('அடுத்த')).toBe('next');
    expect(roundsCommand('dobara bolo')).toBe('repeat');
    expect(roundsCommand('kholo')).toBe('open');
    expect(roundsCommand('band karo')).toBe('stop');
    expect(roundsCommand('what is the BP')).toBeNull();
  });
  it('takes dose times only from what the doctor said', () => {
    const line = (medicine: object) => ({ factId: 'm', kind: 'care_medicine' as const, text: '', spokenText: '', verbatim: [], medicine: medicine as never });
    expect(doseSlots(line({ slots: { morning: true, afternoon: false, night: true }, timesPerDay: 2 }))).toEqual(['morning', 'night']);
    expect(doseSlots(line({ slots: null, timesPerDay: 3 }))).toEqual(['morning', 'afternoon', 'night']);
    expect(doseSlots(line({ slots: null, timesPerDay: null }))).toEqual([]);
    expect(saysTaken('haan le li')).toBe(true);
    expect(saysTaken('எடுத்தேன்')).toBe(true);
    expect(saysTaken('abhi nahi')).toBe(false);
  });
});
