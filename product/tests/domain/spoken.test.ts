import { describe, expect, it } from 'vitest';
import { normalizeSpokenIds, reminderMessage, reminderMinutes, retarget, SAYS_CANCEL, SAYS_MAKE_URGENT, splitRequests, spokenConfirmation, spokenCorrection } from '../../src/domain/spoken';

describe('spoken case ids', () => {
  it('reads ids said as words', () => {
    expect(normalizeSpokenIds('what is missing on IPD one')).toBe('what is missing on IPD 1');
    expect(normalizeSpokenIds('open ai pee dee zero zero two')).toBe('open IPD 002');
    expect(normalizeSpokenIds('i.p.d. ek ka form kholo')).toBe('IPD 1 ka form kholo');
    expect(normalizeSpokenIds('case number two')).toBe('case 2');
    expect(normalizeSpokenIds('BP for GM three, please')).toBe('BP for GM 3, please');
    expect(normalizeSpokenIds('आईपीडी एक')).toBe('IPD 1');
  });
  it('leaves other words and plain digits alone', () => {
    expect(normalizeSpokenIds('send one note to the nurse for IPD-001')).toBe('send one note to the nurse for IPD-001');
    expect(normalizeSpokenIds('BP 150 by 95 for IPD 2')).toBe('BP 150 by 95 for IPD 2');
  });
});

describe('spoken yes and no', () => {
  it('hears yes in three languages', () => {
    for (const words of ['Yes', 'send it', 'haan bhejo', 'Haan ji', 'theek hai', 'हाँ', 'सरी'.replace('सरी', 'சரி'), 'ok send', 'Save it.']) expect(spokenConfirmation(words), words).toBe('yes');
  });
  it('hears permission to show records', () => {
    for (const words of ['haan, dikhao', 'yes allow', 'I allow', 'हाँ दिखाओ', 'சரி காட்டு', 'dikha do']) expect(spokenConfirmation(words), words).toBe('yes');
  });
  it('hears no, and leaves real requests alone', () => {
    for (const words of ['no', 'cancel', 'nahi', 'rehne do', 'வேண்டாம்', 'नहीं']) expect(spokenConfirmation(words), words).toBe('no');
    expect(spokenConfirmation('send the stent detail to the nurse')).toBeNull();
    expect(spokenConfirmation('BP 120 by 80')).toBeNull();
  });
});

describe('corrections and follow-ups', () => {
  it('reads a changed number in each word order', () => {
    expect(spokenCorrection('nahi, 95 nahi 85')).toEqual({ from: '95', to: '85' });
    expect(spokenCorrection('not 95, 85')).toEqual({ from: '95', to: '85' });
    expect(spokenCorrection('85 not 95')).toEqual({ from: '95', to: '85' });
    expect(spokenCorrection('change 95 to 85')).toEqual({ from: '95', to: '85' });
    expect(spokenCorrection('95 ki jagah 85')).toEqual({ from: '95', to: '85' });
    expect(spokenCorrection('BP 150 by 95')).toBeNull();
  });
  it('knows urgent, cancel and another case', () => {
    expect(SAYS_MAKE_URGENT.test('make it urgent')).toBe(true);
    expect(SAYS_MAKE_URGENT.test('urgent karo')).toBe(true);
    expect(SAYS_CANCEL.test('cancel that')).toBe(true);
    expect(SAYS_CANCEL.test('rehne do')).toBe(true);
    expect(retarget('same for IPD-002')).toBe('repeat');
    expect(retarget('IPD 2 ke liye bhi')).toBe('repeat');
    expect(retarget('wrong case, IPD-002')).toBe('replace');
    expect(retarget('galat case, IPD 2 hai')).toBe('replace');
  });
  it('splits joined requests', () => {
    expect(splitRequests('BP 150 by 95 for IPD-002 and tell the doctor')).toEqual(['BP 150 by 95 for IPD-002', 'tell the doctor']);
    expect(splitRequests('IPD-002 ka BP 140 by 90 aur doctor ko batao')).toEqual(['IPD-002 ka BP 140 by 90', 'doctor ko batao']);
  });
});

describe('reminders', () => {
  it('reads the delay', () => {
    expect(reminderMinutes('remind me in 30 minutes to recheck BP')).toBe(30);
    expect(reminderMinutes('remind me in an hour')).toBe(60);
    expect(reminderMinutes('in 2 hours')).toBe(120);
    expect(reminderMinutes('aadhe ghante baad yaad dilana')).toBe(30);
    expect(reminderMinutes('20 minute baad yaad dilao')).toBe(20);
    expect(reminderMinutes('remind me to check')).toBeNull();
  });
  it('keeps only what to do', () => {
    expect(reminderMessage('Remind me in 30 minutes to recheck BP for IPD-002')).toBe('Recheck BP');
    expect(reminderMessage('IPD-002 ka BP 20 minute baad yaad dilao')).toBe('BP');
  });
});
