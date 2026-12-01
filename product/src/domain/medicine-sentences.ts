// Medicine instructions in Hindi and Tamil, built from the structured medicine (name, strength, dose, how often, food,
// how long) with fixed sentence templates: no machine translation, and the medicine's name and strength are kept
// exactly as the doctor said them. Only medicines get sentences: tests, warnings and advice are the doctor's own words.
//
// DRAFT. These templates have not been reviewed by a fluent clinician, so they are never the instruction: the
// patient screen shows them labelled as a draft under the English line, and only in the synthetic demo
// (care-plan-view.ts keeps CLINICAL_SENTENCES at English until a review adds a language there).
import type { MedicineItem } from './care-plan';
import type { LanguageCode } from './languages';

export const DRAFT_MEDICINE_LANGUAGES: readonly LanguageCode[] = ['hi', 'ta'];

type Words = {
  count: Record<number, string>;
  form: Record<string, string>;
  times: (n: number) => string;
  meal: Record<NonNullable<MedicineItem['mealTiming']>, string>;
  duration: (count: number, unit: 'day' | 'week' | 'month') => string;
  schedule: (pattern: string) => string;
  sentence: (parts: { medicine: string; dose: string | null; times: string | null; meal: string | null; duration: string | null }) => string;
};

const HINDI: Words = {
  count: { 0.5: 'आधी', 1: 'एक', 2: 'दो', 3: 'तीन', 4: 'चार', 5: 'पाँच' },
  form: { tablet: 'गोली', capsule: 'कैप्सूल', ml: 'मिलीलीटर', drop: 'बूंद', puff: 'पफ़', sachet: 'पाउच', spoon: 'चम्मच', teaspoon: 'छोटा चम्मच' },
  times: n => ({ 1: 'दिन में एक बार', 2: 'दिन में दो बार', 3: 'दिन में तीन बार', 4: 'दिन में चार बार' } as Record<number, string>)[n] ?? `दिन में ${n} बार`,
  meal: { 'before food': 'खाने से पहले', 'after food': 'खाने के बाद', 'with food': 'खाने के साथ' },
  duration: (count, unit) => `${HINDI.count[count] ?? count} ${{ day: 'दिन', week: 'हफ़्ते', month: 'महीने' }[unit]} तक`,
  schedule: pattern => `(सुबह-दोपहर-रात: ${pattern})`,
  sentence: ({ medicine, dose, times, meal, duration }) => `${medicine}: ${[dose, times, meal, duration].filter(Boolean).join(', ')} लें।`,
};

const TAMIL: Words = {
  count: { 0.5: 'அரை', 1: 'ஒரு', 2: 'இரண்டு', 3: 'மூன்று', 4: 'நான்கு', 5: 'ஐந்து' },
  form: { tablet: 'மாத்திரை', capsule: 'கேப்ஸ்யூல்', ml: 'மி.லி.', drop: 'சொட்டு', puff: 'பஃப்', sachet: 'பாக்கெட்', spoon: 'கரண்டி', teaspoon: 'தேக்கரண்டி' },
  times: n => ({ 1: 'நாளொன்றுக்கு ஒரு முறை', 2: 'நாளொன்றுக்கு இரண்டு முறை', 3: 'நாளொன்றுக்கு மூன்று முறை', 4: 'நாளொன்றுக்கு நான்கு முறை' } as Record<number, string>)[n] ?? `நாளொன்றுக்கு ${n} முறை`,
  meal: { 'before food': 'உணவுக்கு முன்', 'after food': 'உணவுக்குப் பின்', 'with food': 'உணவுடன்' },
  duration: (count, unit) => `${TAMIL.count[count] ?? count} ${{ day: count === 1 ? 'நாள்' : 'நாட்கள்', week: 'வாரம்', month: 'மாதம்' }[unit]} வரை`,
  schedule: pattern => `(காலை-மதியம்-இரவு: ${pattern})`,
  sentence: ({ medicine, dose, times, meal, duration }) => `${medicine}: ${[dose, times, meal, duration].filter(Boolean).join(', ')} எடுத்துக்கொள்ளவும்.`,
};

const WORDS: Partial<Record<LanguageCode, Words>> = { hi: HINDI, ta: TAMIL };

/** The draft sentence for one medicine in Hindi or Tamil, or null (another language, or a medicine without a frequency). */
export function medicineSentence(item: MedicineItem, language: LanguageCode): string | null {
  const words = WORDS[language];
  if (!words || !item.timesPerDay) return null;
  const medicine = [item.name, item.strength].filter(Boolean).join(' ');
  const form = item.dose ? words.form[item.dose.form] ?? item.dose.form : null;
  const dose = item.dose ? `${words.count[item.dose.count] ?? item.dose.count} ${form}` : null;
  const times = `${words.times(item.timesPerDay)}${item.schedule ? ` ${words.schedule(item.schedule)}` : ''}`;
  return words.sentence({ medicine, dose, times, meal: item.mealTiming ? words.meal[item.mealTiming] : null,
    duration: item.duration ? words.duration(item.duration.count, item.duration.unit) : null });
}
