import { describe, expect, it } from 'vitest';
import { checkAnswer, consentFrom, extractAnswers, supported, withAiProposals } from '../../src/domain/form-extract';
import { formAppliesTo, formStatus, formTemplate, parseFormTemplate, type FormRecord } from '../../src/domain/forms';
import admission from '../../seed/forms/admission.json';

const template = formTemplate('admission')!;
const section = (id: string) => template.sections.find(item => item.id === id)!;
const field = (id: string) => template.sections.flatMap(item => item.fields).find(item => item.id === id)!;
const whole = { fieldId: null, candidate: null };
const heard = (proposals: ReturnType<typeof extractAnswers>) => Object.fromEntries(proposals.map(item => [item.fieldId, item.status === 'heard' ? item.value : item.status]));

describe('form templates are data, checked on load', () => {
  it('loads the admission form with text in every language', () => {
    expect(template.sections.map(item => item.id)).toEqual(['about', 'contact', 'health', 'scheme']);
    expect(template.consent?.note.en).toMatch(/signed consent form is still required/);
    expect(formAppliesTo(template, 'SYN-IPD-002')).toBe(true);
    expect(formAppliesTo(template, 'SYN-OPD-20261130-001')).toBe(false);
  });

  it('refuses a template with a missing translation, an unknown kind or a duplicate id', () => {
    const copy = () => JSON.parse(JSON.stringify(admission)) as typeof admission;
    const noTamil = copy(); delete (noTamil.sections[1].fields[0].question as Partial<typeof noTamil.sections[1]['fields'][0]['question']>).ta;
    expect(() => parseFormTemplate(noTamil)).toThrow(/kin_name\.question\.ta/);
    const badKind = copy(); (badKind.sections[0].fields[0] as { kind: string }).kind = 'aadhaar_number';
    expect(() => parseFormTemplate(badKind)).toThrow(/name\.kind/);
    const duplicate = copy(); duplicate.sections[1].fields[0].id = 'name';
    expect(() => parseFormTemplate(duplicate)).toThrow(/duplicate/);
  });
});

describe('answers are understood from one sentence, in English, Hindi and Tamil', () => {
  it('fills name, relationship and phone of the person to contact', () => {
    expect(heard(extractAnswers(section('contact'), 'My son Arjun. His number is 98410 23456.', 'en', whole)))
      .toEqual({ kin_name: 'Arjun', kin_relationship: 'son', kin_phone: '9841023456' });
    expect(heard(extractAnswers(section('contact'), 'मेरा बेटा अर्जुन, उसका नंबर 98410 23456 है।', 'hi', whole)))
      .toEqual({ kin_name: 'अर्जुन', kin_relationship: 'son', kin_phone: '9841023456' });
    expect(heard(extractAnswers(section('contact'), 'என் மகன் அர்ஜுன், அவர் எண் 98410 23456.', 'ta', whole)))
      .toEqual({ kin_name: 'அர்ஜுன்', kin_relationship: 'son', kin_phone: '9841023456' });
  });

  it('keeps the words each answer came from', () => {
    const [name] = extractAnswers(section('contact'), 'My son Arjun. His number is 98410 23456.', 'en', whole);
    expect(name).toMatchObject({ value: 'Arjun', sourceWords: 'son Arjun', display: 'Arjun' });
  });

  it('reads about-you details, and does not take "female" for a name', () => {
    expect(heard(extractAnswers(section('about'), 'My name is Sunita Rao, I am 58 years old, female, and my number is 98400 11223.', 'en', whole)))
      .toEqual({ name: 'Sunita Rao', age: '58', sex: 'female', mobile: '9840011223' });
    expect(heard(extractAnswers(section('about'), 'I am female', 'en', whole))).toEqual({ sex: 'female' });
  });

  it('never guesses an allergy: a doubtful one is left empty and asked again', () => {
    const health = extractAnswers(section('health'), 'I take metformin for sugar. I think I am allergic to penicillin or something like that.', 'en', whole);
    expect(health).toEqual([
      expect.objectContaining({ fieldId: 'medicines', status: 'heard', value: 'Metformin' }),
      expect.objectContaining({ fieldId: 'allergies', status: 'unsure', value: null, candidate: 'penicillin' }),
    ]);
    const hindi = extractAnswers(section('health'), 'मैं मेटफॉर्मिन लेती हूँ। मुझे शायद पेनिसिलिन से एलर्जी है।', 'hi', whole);
    expect(heard(hindi)).toEqual({ medicines: 'मेटफॉर्मिन', allergies: 'unsure' });
    // The direct question: yes fills what was asked about, no means none, "I don't know" is saved as not known.
    const ask = { fieldId: 'allergies', candidate: 'penicillin' };
    expect(heard(extractAnswers(section('health'), 'Yes', 'en', ask))).toEqual({ allergies: 'Penicillin' });
    expect(heard(extractAnswers(section('health'), 'No', 'en', ask))).toEqual({ allergies: 'none' });
    expect(heard(extractAnswers(section('health'), "I don't know", 'en', ask))).toEqual({ allergies: 'not_known' });
    expect(heard(extractAnswers(section('health'), 'पता नहीं', 'hi', ask))).toEqual({ allergies: 'not_known' });
  });

  it('understands none, and a yes or no about the Ayushman card', () => {
    expect(heard(extractAnswers(section('health'), "I don't take any medicines and I have no allergies", 'en', whole))).toEqual({ medicines: 'none', allergies: 'none' });
    expect(heard(extractAnswers(section('scheme'), 'हाँ, मेरे पास कार्ड है', 'hi', whole))).toEqual({ ayushman_card: 'yes' });
    expect(heard(extractAnswers(section('scheme'), 'जी नहीं', 'hi', whole))).toEqual({ ayushman_card: 'no' });
    expect(heard(extractAnswers(section('scheme'), 'Maybe, I am not sure', 'en', whole))).toEqual({ ayushman_card: 'unsure' });
  });

  it('asks a phone number again rather than guessing one from two', () => {
    expect(heard(extractAnswers(section('contact'), 'Call 98410 23456 or 98400 11223', 'en', { fieldId: 'kin_phone', candidate: null }))).toEqual({ kin_phone: 'unsure' });
  });
});

describe('a saved answer must be backed by the words', () => {
  it('accepts values the words support and refuses anything else', () => {
    const doubt = 'I think I am allergic to penicillin or something like that.';
    expect(supported(field('allergies'), 'Penicillin', 'Yes', doubt, 'en')).toBe(true);
    expect(supported(field('allergies'), 'Aspirin', 'Yes', doubt, 'en')).toBe(false);
    expect(supported(field('kin_phone'), '9841023456', 'His number is 98410 23456', null, 'en')).toBe(true);
    expect(supported(field('kin_phone'), '9841023457', 'His number is 98410 23456', null, 'en')).toBe(false);
    expect(supported(field('kin_relationship'), 'wife', 'My son Arjun', null, 'en')).toBe(false);
    // Free text copied from an undoubted part of the answer (what an AI might propose) is accepted.
    expect(supported(field('kin_name'), 'Arjun', 'My boy Arjun will come', null, 'en')).toBe(true);
    expect(supported(field('allergies'), 'penicillin', 'I think penicillin, maybe', null, 'en')).toBe(false);
  });

  it('allows "not known" only where the form allows it', () => {
    const notKnown = { status: 'not_known' as const, value: null, exactText: "I don't know", sourceWords: "I don't know", context: null, language: 'en' as const, source: 'typed' as const };
    expect(checkAnswer(field('allergies'), notKnown)).toBeNull();
    expect(checkAnswer(field('kin_phone'), notKnown)).toMatch(/needs an answer/);
  });
});

describe('AI proposals', () => {
  it('fill only what the rules missed, never a doubtful field, and only from the words', () => {
    const text = 'My boy Arjun will come. His number is 98410 23456.';
    const rules = extractAnswers(section('contact'), text, 'en', whole);
    expect(heard(rules)).toEqual({ kin_phone: '9841023456' });
    const merged = withAiProposals(section('contact'), rules, [
      { fieldId: 'kin_name', value: 'arjun', sourceWords: 'Arjun' },
      { fieldId: 'kin_relationship', value: 'son', sourceWords: 'My boy' }, // "boy" is not a relationship word the rules know
      { fieldId: 'kin_phone', value: '9999999999', sourceWords: '98410 23456' }, // rules already answered
    ], text, 'en', whole);
    expect(heard(merged)).toEqual({ kin_phone: '9841023456', kin_name: 'Arjun' });

    const doubtful = 'I take metformin. I think I am allergic to penicillin or something.';
    const health = extractAnswers(section('health'), doubtful, 'en', whole);
    expect(heard(withAiProposals(section('health'), health, [{ fieldId: 'allergies', value: 'penicillin', sourceWords: 'penicillin' }], doubtful, 'en', whole)))
      .toEqual({ medicines: 'Metformin', allergies: 'unsure' });
    expect(heard(withAiProposals(section('contact'), [], [{ fieldId: 'kin_name', value: 'Ravi', sourceWords: 'Ravi' }], 'My son Arjun', 'en', whole))).toEqual({});
  });
});

describe('spoken consent is decided by rules from the exact words', () => {
  it('needs a clear yes or no; a question or doubt goes to staff', () => {
    expect(consentFrom('हाँ, मैं सहमत हूँ।', 'hi')).toBe('agreed');
    expect(consentFrom('मैं सहमत नहीं हूँ', 'hi')).toBe('declined');
    expect(consentFrom('ஆமாம், சம்மதிக்கிறேன்', 'ta')).toBe('agreed');
    expect(consentFrom('Yes I agree', 'en')).toBe('agreed');
    expect(consentFrom('No, I do not agree', 'en')).toBe('declined');
    expect(consentFrom('What does that mean?', 'en')).toBe('unsure');
    expect(consentFrom('Maybe', 'en')).toBe('unsure');
  });
});

describe('form status', () => {
  it('moves from not started to waiting for a witness to complete', () => {
    const base: FormRecord = { formId: 'admission', formVersion: 1, encounterId: 'SYN-IPD-002', revision: 1, answers: {}, confirmedSections: ['about', 'contact', 'health', 'scheme'],
      reviewedAt: null, consent: null, updatedAt: 'now', updatedBy: { id: 'u', name: 'N', role: 'nurse' } };
    const consent = { decision: 'agreed' as const, words: 'yes', language: 'en' as const, machineTranslation: null, consenter: 'patient' as const, representative: null,
      interpreter: null, recordedAt: 'now', recordedBy: { id: 'u', name: 'N', role: 'nurse' }, witness: null };
    expect(formStatus(template, null)).toBe('not_started');
    expect(formStatus(template, { ...base, confirmedSections: ['about'] })).toBe('in_progress');
    expect(formStatus(template, base)).toBe('in_progress');
    expect(formStatus(template, { ...base, reviewedAt: 'now' })).toBe('awaiting_consent');
    expect(formStatus(template, { ...base, reviewedAt: 'now', consent })).toBe('awaiting_witness');
    expect(formStatus(template, { ...base, reviewedAt: 'now', consent: { ...consent, witness: { id: 'n', name: 'N', role: 'nurse', at: 'now' } } })).toBe('complete');
  });
});
