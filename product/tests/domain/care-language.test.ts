import { describe, expect, it } from 'vitest';
import { canonicalCareText, canonicalQuestion } from '../../src/domain/care-language';
import { parseCareSentence, parseMedicine, readCareItem, type MedicineItem } from '../../src/domain/care-plan';
import { answerPlanQuestion } from '../../src/domain/care-plan-questions';
import { doseGuard, structureNotes } from '../../src/domain/notes';

const medicine = (text: string) => parseMedicine(text) as MedicineItem | null;
const slots = (item: MedicineItem | null) => item && { name: item.name, strength: item.strength, dose: item.dose, timesPerDay: item.timesPerDay,
  schedule: item.schedule, mealTiming: item.mealTiming, duration: item.duration, unparsed: item.unparsed };

describe('Hindi, Tamil and Hinglish dictation (B6)', () => {
  it('leaves English exactly as it was', () => {
    for (const text of ['Paracetamol 650 mg one tablet three times a day after food for 3 days', 'CBC and urine routine today', 'Do not take this with milk']) {
      expect(canonicalCareText(text)).toBe(text);
    }
  });

  it('reads the same medicine from Hindi, Tamil and Hinglish, keeping the doctor\'s own words', () => {
    const expected = { strength: '650 mg', dose: { count: 1, form: 'tablet' }, timesPerDay: 3, schedule: null, mealTiming: 'after food',
      duration: { count: 5, unit: 'day' }, unparsed: [] };
    const hindi = medicine('पैरासिटामोल 650 mg एक गोली दिन में तीन बार खाने के बाद 5 दिन तक लें।');
    expect(slots(hindi)).toEqual({ name: 'पैरासिटामोल', ...expected });
    expect(hindi!.exactText).toBe('पैरासिटामोल 650 mg एक गोली दिन में तीन बार खाने के बाद 5 दिन तक लें');
    expect(slots(medicine('Paracetamol 650 mg ek goli din mein teen baar khane ke baad 5 din'))).toEqual({ name: 'Paracetamol', ...expected });
    expect(slots(medicine('Paracetamol 650 mg ஒரு மாத்திரை ஒரு நாளைக்கு மூன்று முறை சாப்பாட்டுக்கு பின் 5 நாள்'))).toEqual({ name: 'Paracetamol', ...expected });
  });

  it('reads morning-and-evening as a literal pattern, and weeks', () => {
    expect(slots(medicine('Amoxicillin 500 mg सुबह-शाम 1 हफ्ता'))).toMatchObject({ timesPerDay: 2, schedule: '1-0-1', duration: { count: 1, unit: 'week' } });
    expect(slots(medicine('Metformin 500 mg காலை இரவு சாப்பாட்டுக்கு முன் 1 மாதம்'))).toMatchObject({ schedule: '1-0-1', mealTiming: 'before food', duration: { count: 1, unit: 'month' } });
  });

  it('never guesses: uncertain, negated or per-week phrases are not read as a medicine', () => {
    expect(medicine('Paracetamol 650 mg ज़रूरत हो तो दिन में दो बार 3 दिन')).toBeNull(); // "if needed"
    expect(medicine('Ibuprofen 400 mg मत लेना')).toBeNull(); // negation
    expect(medicine('Paracetamol 650 mg दो बार 3 दिन')).toBeNull(); // "two times": per day or per week was not said
    expect(medicine('Paracetamol 650 mg हफ्ते में दो बार 3 दिन')).toBeNull();
    // "एक दिन में दो गोली" is "two tablets in a day", not "for one day".
    const perDay = medicine('Paracetamol 650 mg एक दिन में दो गोली रोज़ दो बार 3 दिन');
    expect(perDay?.unparsed).toContain('per-day');
  });

  it('reads Hindi and Tamil tests and follow-ups; "कल" (yesterday or tomorrow) is not read', () => {
    expect(parseCareSentence('CBC और dengue NS1 टेस्ट आज').map(item => item.type === 'test' && [item.name, item.when])).toEqual([['CBC', 'today'], ['dengue NS1', 'today']]);
    expect(parseCareSentence('CBC டெஸ்ட் நாளை')).toMatchObject([{ type: 'test', name: 'CBC', when: 'tomorrow' }]);
    expect(parseCareSentence('CBC टेस्ट कल')).toEqual([]);
    const followup = parseCareSentence('5 दिन बाद फिर आना');
    expect(followup).toMatchObject([{ type: 'followup', after: { count: 5, unit: 'day' }, text: '5 दिन बाद फिर आना' }]);
    expect(parseCareSentence('ஒரு வாரம் கழித்து மீண்டும் வாருங்கள்')).toMatchObject([{ type: 'followup', after: { count: 1, unit: 'week' } }]);
  });

  it('reads Hindi, Tamil and Hinglish warnings (a condition and "come back now") and avoid items, in the doctor\'s words', () => {
    expect(parseCareSentence('अगर बुखार 102 से ज़्यादा हो तो तुरंत वापस आएं')).toEqual([
      { type: 'warning', text: 'अगर बुखार 102 से ज़्यादा हो तो तुरंत वापस आएं', exactText: 'अगर बुखार 102 से ज़्यादा हो तो तुरंत वापस आएं' }]);
    expect(parseCareSentence('மூச்சு விட கஷ்டமாக இருந்தால் உடனே அவசர பிரிவுக்கு வாருங்கள்')).toMatchObject([{ type: 'warning' }]);
    expect(parseCareSentence('agar saans phoole to turant emergency aana')).toMatchObject([{ type: 'warning' }]);
    expect(parseCareSentence('तेल वाला खाना मत खाइए।')).toEqual([{ type: 'avoid', text: 'तेल वाला खाना मत खाइए', exactText: 'तेल वाला खाना मत खाइए' }]);
    expect(parseCareSentence('இனிப்பு சாப்பிட வேண்டாம்')).toMatchObject([{ type: 'avoid' }]);
    expect(parseCareSentence('thanda pani mat piyo')).toMatchObject([{ type: 'avoid' }]);
    // A condition without "come back now" is not a warning, and "if … then don't" is not a plain avoid item.
    expect(parseCareSentence('अगर बुखार हो तो आराम करें')).toEqual([]);
    expect(parseCareSentence('अगर पेट खराब हो तो दूध मत पीजिए')).toEqual([]);
  });

  it('a stored item is valid only if it is exactly what its own words parse to, in any language', () => {
    const [item] = parseCareSentence('पैरासिटामोल 650 mg दिन में तीन बार खाने के बाद 5 दिन');
    expect(readCareItem(JSON.stringify(item), item.exactText)).toEqual(item);
    expect(readCareItem(JSON.stringify({ ...item, timesPerDay: 2 }), item.exactText)).toBeNull();
  });

  it('splits Hindi notes on the Devanagari full stop and highlights drug names, numbers and frequencies in the doctor\'s words', () => {
    const notes = structureNotes('पैरासिटामोल 650 mg दिन में तीन बार खाने के बाद 5 दिन। CBC टेस्ट आज।');
    expect(notes.proposals.map(proposal => proposal.item.type)).toEqual(['medicine', 'test']);
    const text = notes.proposals[0].item.exactText;
    expect(doseGuard(text, ['पैरासिटामोल']).map(span => [span.kind, span.text])).toEqual([
      ['drug', 'पैरासिटामोल'], ['number', '650 mg'], ['frequency', 'दिन में तीन बार'], ['meal', 'खाने के बाद'], ['duration', '5 दिन'],
    ]);
  });
});

describe('Hindi and Tamil questions about the plan (P7)', () => {
  const plan = [
    { factId: 'care-medicine-1', item: parseCareSentence('Paracetamol 650 mg one tablet three times a day after food for 5 days')[0] },
    { factId: 'care-test-1', item: parseCareSentence('CBC test today')[0] },
    { factId: 'care-followup-1', item: parseCareSentence('Review after 5 days')[0] },
  ];

  it('understands the same questions in Hindi, Tamil and Hinglish and answers from the confirmed plan', () => {
    expect(canonicalQuestion('How many days?')).toBe('How many days?');
    expect(answerPlanQuestion(plan, 'दवा कितने दिन लेनी है?')?.answer).toBe('The confirmed plan says to take Paracetamol 650 mg for five days.');
    expect(answerPlanQuestion(plan, 'எத்தனை முறை சாப்பிட வேண்டும்?')?.answer).toBe('The confirmed plan says Paracetamol 650 mg three times a day.');
    expect(answerPlanQuestion(plan, 'kaun si dawa khane ke baad')?.factIds).toEqual(['care-medicine-1']);
    expect(answerPlanQuestion(plan, 'कौन से टेस्ट करवाने हैं?')?.answer).toContain('CBC');
    expect(answerPlanQuestion(plan, 'மீண்டும் எப்போது வர வேண்டும்?')?.factIds).toEqual(['care-followup-1']);
    expect(answerPlanQuestion(plan, 'क्या मैं शराब पी सकता हूँ?')).toBeNull(); // not in the plan: saved for the doctor
  });
});
