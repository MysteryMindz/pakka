import { describe, expect, it } from 'vitest';
import { packFor } from '../../src/domain/language-packs';
import type { LanguageCode } from '../../src/domain/languages';
import { parseField, type RegistrationField } from '../../src/domain/registration';
import {
  completeTurn, newSessionState, prepareTurn, turnView,
  type ProposedField, type RegistrationSessionState,
} from '../../src/domain/registration-turn';

function say(state: RegistrationSessionState, exactText: string, options: { language?: LanguageCode; field?: RegistrationField; proposals?: ProposedField[] } = {}) {
  const request = { language: options.language ?? state.language, exactText, field: options.field ?? null, sttLanguage: null };
  const outcome = completeTurn(prepareTurn(state, request), request, options.proposals ?? null);
  return { outcome, view: turnView('session-1', outcome) };
}

function run(language: LanguageCode, answers: string[]) {
  let state = newSessionState(language);
  for (const answer of answers) state = say(state, answer).outcome.state;
  return state;
}

describe('per-language field parsing', () => {
  it('reads Hindi and Tamil numbers, sex and duration words without guessing', () => {
    const hi = packFor('hi');
    const ta = packFor('ta');
    expect(parseField('age', 'मेरी उम्र 45 साल है', hi).value).toBe('45');
    expect(parseField('age', '४५', hi).value).toBe('45');
    expect(parseField('sex', 'महिला', hi).value).toBe('female');
    expect(parseField('duration', 'तीन दिन से', hi).value).toBe('3 days');
    expect(parseField('duration', 'மூன்று நாளா', ta).value).toBe('3 days');
    expect(parseField('sex', 'ஆண்', ta).value).toBe('male');
    expect(parseField('name', 'मेरा नाम रमेश नायक है', hi).value).toBe('रमेश नायक');
    expect(parseField('name', 'என் பெயர் முருகன்', ta).value).toBe('முருகன்');
  });

  it('refuses uncertain or ambiguous numbers in every language', () => {
    expect(parseField('age', 'शायद 45', packFor('hi')).error).toBe(packFor('hi').errors.age);
    expect(parseField('age', 'சுமார் 60', packFor('ta')).value).toBeUndefined();
    expect(parseField('age', '45 or 46', packFor('en')).value).toBeUndefined();
    expect(parseField('duration', '3 or 4 days', packFor('en')).value).toBeUndefined();
    expect(parseField('mobile', 'शायद 98410 23456', packFor('hi')).value).toBeUndefined();
  });
});

describe('registration turns (rule-based, no AI key)', () => {
  it('completes a Hindi registration and reads it back in Hindi with spaced digits', () => {
    const state = run('hi', ['मेरा नाम रमेश नायक है', '45', 'पुरुष', '98410 23456', 'गंजाम, ओडिशा', 'बुखार और बदन दर्द', '3 दिन']);
    const view = turnView('s', { state, switched: false, filledThisTurn: [], error: null, danger: false, extractor: 'rules' });
    expect(view.nextQuestion).toBeNull();
    expect(view.readback?.text).toContain('रमेश नायक');
    expect(view.readback?.text).toContain('पुरुष');
    expect(view.readback?.text).toContain('3 दिन');
    expect(view.readback?.spokenText).toContain('9, 8, 4, 1, 0, 2, 3, 4, 5, 6');
    expect(view.fields.duration).toMatchObject({ value: '3 days', display: '3 दिन', language: 'hi' });
  });

  it('completes a Tamil registration and asks every question in Tamil', () => {
    let state = newSessionState('ta');
    const first = say(state, '');
    expect(first.view.nextQuestion).toEqual({ field: 'name', text: packFor('ta').questions.name });
    state = run('ta', ['என் பெயர் முருகன்', '72', 'ஆண்', '9841023456', 'தாம்பரம், தமிழ்நாடு', 'காய்ச்சல் மற்றும் இருமல்', 'மூன்று நாளா']);
    const view = say(state, 'ok').view;
    expect(view.readback?.text).toContain('முருகன்');
    expect(view.readback?.text).toContain('3 நாட்கள்');
  });

  it('switches language mid-way and keeps every field already filled', () => {
    let state = run('en', ['My name is Ramesh Nayak', '45']);
    const switched = say(state, 'Hindi mein bolo');
    expect(switched.view).toMatchObject({ language: 'hi', switched: true, filledThisTurn: [] });
    expect(switched.view.fields.name?.value).toBe('Ramesh Nayak');
    expect(switched.view.nextQuestion).toEqual({ field: 'sex', text: packFor('hi').questions.sex });
    state = say(switched.outcome.state, 'पुरुष').outcome.state;
    expect(state.draft.fields.sex).toMatchObject({ value: 'male', language: 'hi' });
    expect(state.draft.fields.age).toMatchObject({ value: '45', language: 'en' });
  });

  it('shows a same-language error and keeps the question when nothing parses', () => {
    const { view } = say(run('hi', ['रमेश नायक']), 'बहुत ज़्यादा');
    expect(view.error).toBe(packFor('hi').errors.age);
    expect(view.nextQuestion?.field).toBe('age');
  });

  it('a correction changes only the named field', () => {
    const state = run('en', ['Ramesh Nayak', '45', 'male', '9841023456', 'Ganjam Odisha', 'Fever', '3 days']);
    const { view } = say(state, '54', { field: 'age' });
    expect(view.filledThisTurn).toEqual(['age']);
    expect(view.fields.age?.value).toBe('54');
    expect(view.fields.name?.value).toBe('Ramesh Nayak');
    expect(view.readback?.text).toContain('age 54');
  });

  it('stops the form on a danger phrase in any language until the problem is corrected', () => {
    const state = run('en', ['Ramesh Nayak', '45']);
    const danger = say(state, 'எனக்கு நெஞ்சு வலி');
    expect(danger.outcome.danger).toBe(true);
    expect(danger.view.warning?.message).toBe(packFor('en').emergencyMessage);
    expect(danger.view.nextQuestion).toBeNull();
    const still = say(danger.outcome.state, 'male');
    expect(still.view.warning).not.toBeNull();
    expect(still.view.fields.sex).toBeUndefined();
    const corrected = say(danger.outcome.state, 'Fever', { field: 'problem' });
    expect(corrected.view.warning).toBeNull();
    expect(corrected.view.fields.problem?.value).toBe('Fever');
  });
});

describe('AI proposals are only accepted when the patient\'s words back them', () => {
  const sentence = 'My name is Ramesh Nayak, I am 45, fever for 3 days';

  it('fills several fields from one sentence', () => {
    const { view } = say(newSessionState('en'), sentence, { proposals: [
      { field: 'name', value: 'Ramesh Nayak', sourceWords: 'Ramesh Nayak' },
      { field: 'age', value: '45', sourceWords: 'I am 45' },
      { field: 'problem', value: 'fever', sourceWords: 'fever' },
      { field: 'duration', value: '3 days', sourceWords: 'for 3 days' },
    ] });
    expect(view.filledThisTurn).toEqual(['name', 'age', 'problem', 'duration']);
    expect(view.extractor).toBe('claude');
    expect(view.nextQuestion?.field).toBe('sex');
    expect(view.fields.age?.exactText).toBe(sentence);
  });

  it('drops invented, translated or unsupported values', () => {
    const { view } = say(newSessionState('en'), sentence, { proposals: [
      { field: 'mobile', value: '9841023456', sourceWords: '98410 23456' },
      { field: 'sex', value: 'male', sourceWords: 'Ramesh' },
      { field: 'age', value: '46', sourceWords: 'I am 45' },
      { field: 'location', value: 'Odisha', sourceWords: 'Odisha' },
      { field: 'problem', value: 'pyrexia', sourceWords: 'fever' },
    ] });
    expect(view.filledThisTurn).toEqual([]);
    expect(view.fields).toEqual({});
    // The rule parser then refuses the whole sentence as a name, so the question is asked again.
    expect(view.error).toBe(packFor('en').errors.name);
    expect(view.nextQuestion?.field).toBe('name');
  });

  it('falls back to the rule parser for the asked field when the AI finds nothing', () => {
    const { view } = say(newSessionState('en'), 'Ramesh Nayak', { proposals: [] });
    expect(view.fields.name?.value).toBe('Ramesh Nayak');
  });

  it('only lets a correction touch its own field', () => {
    const state = run('en', ['Ramesh Nayak', '45']);
    const { view } = say(state, 'I am 54, mobile 9841023456', { field: 'age', proposals: [
      { field: 'age', value: '54', sourceWords: 'I am 54' },
      { field: 'mobile', value: '9841023456', sourceWords: '9841023456' },
    ] });
    expect(view.filledThisTurn).toEqual(['age']);
    expect(view.fields.mobile).toBeUndefined();
  });
});
