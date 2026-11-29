export const registrationFields = ['name', 'age', 'sex', 'mobile', 'location', 'problem', 'duration'] as const;
export type RegistrationField = typeof registrationFields[number];
export interface SpokenField { value: string; exactText: string; }
export interface RegistrationDraft {
  fields: Partial<Record<RegistrationField, SpokenField>>;
  error: string | null;
  warning: string | null;
}

export const questions: Record<RegistrationField, string> = {
  name: 'What is your full name?',
  age: 'How old are you?',
  sex: 'What sex should be recorded: male, female, or other?',
  mobile: 'What is your ten-digit mobile number?',
  location: 'What area and home state are you from?',
  problem: 'What brings you to the hospital today?',
  duration: 'How long has this been happening? Say a number and days, weeks, or months.',
};

const emergencyPhrases = [/\bchest pain\b/i, /\bcan['’]?t breathe\b/i, /\bsevere bleeding\b/i, /\bunconscious\b/i];
export const EMERGENCY_MESSAGE = 'Please seek emergency staff now. This phrase check cannot diagnose or decide urgency. Do not wait for an OPD token.';
export function hasDangerPhrase(exactText: string): boolean {
  return emergencyPhrases.some(phrase => phrase.test(exactText));
}
const unitWords: Record<string, number> = { zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9 };
const teenWords: Record<string, number> = { ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19 };
const tensWords: Record<string, number> = { twenty: 20, thirty: 30, forty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90 };

function spokenNumber(text: string): number | null {
  const words = text.toLowerCase().replace(/-/g, ' ').replace(/\band\b/g, '').trim().split(/\s+/);
  if (words.length === 1 && /^\d{1,3}$/.test(words[0])) return Number(words[0]);
  if (words.length === 1) return unitWords[words[0]] ?? teenWords[words[0]] ?? tensWords[words[0]] ?? null;
  if (words.length === 2 && tensWords[words[0]] !== undefined && unitWords[words[1]] !== undefined)
    return tensWords[words[0]] + unitWords[words[1]];
  if (words[0] === 'one' && words[1] === 'hundred') {
    if (words.length === 2) return 100;
    const tail = spokenNumber(words.slice(2).join(' '));
    return tail !== null && tail <= 20 ? 100 + tail : null;
  }
  return null;
}

function spokenPhone(text: string): string | null {
  const words = text.trim().toLowerCase().split(/[\s,-]+/);
  if (!words.length) return null;
  let digits = '';
  for (const word of words) {
    if (/^\d+$/.test(word)) digits += word;
    else if (unitWords[word] !== undefined) digits += String(unitWords[word]);
    else return null;
  }
  return /^\d{10}$/.test(digits) ? digits : null;
}

export function emptyRegistration(): RegistrationDraft {
  return { fields: {}, error: null, warning: null };
}

export function nextQuestion(draft: RegistrationDraft): RegistrationField | null {
  if (draft.warning) return null;
  return registrationFields.find(field => !draft.fields[field]) ?? null;
}

function parseField(field: RegistrationField, exactText: string): { value?: string; error?: string } {
  const text = exactText.trim();
  if (field === 'name') {
    const value = text.replace(/^(?:my name is|i am|i'm)\s+/i, '').trim();
    return /^[\p{L}][\p{L}\p{M} .'-]{1,78}$/u.test(value) && value.length >= 3
      ? { value } : { error: 'Please say or type your full name.' };
  }
  if (field === 'age') {
    const clean = text.replace(/^(?:i am|i'm)\s+/i, '').replace(/\s+years?(?:\s+old)?$/i, '');
    const age = spokenNumber(clean);
    return age !== null && Number.isInteger(age) && age >= 0 && age <= 120
      ? { value: String(age) } : { error: 'Please give an age from 0 to 120.' };
  }
  if (field === 'sex') {
    const value = text.toLowerCase();
    return ['male', 'female', 'other'].includes(value)
      ? { value } : { error: 'Please choose male, female, or other.' };
  }
  if (field === 'mobile') {
    const digits = spokenPhone(text);
    return digits
      ? { value: digits } : { error: 'Please say exactly ten digits, with no other words.' };
  }
  if (field === 'duration') {
    const match = text.match(/^(.+)\s+(days?|weeks?|months?|years?)$/i);
    const count = match ? spokenNumber(match[1]) : null;
    return match && count !== null && count > 0
      ? { value: `${count} ${match[2].toLowerCase()}` }
      : { error: 'Please give a number and a duration, such as 3 days.' };
  }
  return text.length >= 3 && text.length <= 200 && !/[\u0000-\u001f]/.test(text)
    ? { value: text } : { error: 'Please give a short, clear answer.' };
}

export function answerRegistration(draft: RegistrationDraft, field: RegistrationField, exactText: string): RegistrationDraft {
  if (hasDangerPhrase(exactText)) {
    return { ...draft, error: null, warning: EMERGENCY_MESSAGE };
  }
  const parsed = parseField(field, exactText);
  if (!parsed.value) return { ...draft, error: parsed.error ?? 'Please try again.', warning: null };
  return {
    fields: { ...draft.fields, [field]: { value: parsed.value, exactText } },
    error: null,
    warning: null,
  };
}

export function registrationReadback(draft: RegistrationDraft): string | null {
  if (nextQuestion(draft) !== null || draft.warning) return null;
  const f = draft.fields;
  return `${f.name!.value}, age ${f.age!.value}, ${f.sex!.value}, mobile ${f.mobile!.value}, from ${f.location!.value}; ${f.problem!.value} for ${f.duration!.value}. Is that correct?`;
}

export function registrationSpokenReadback(draft: RegistrationDraft): string | null {
  const readback = registrationReadback(draft);
  if (!readback) return null;
  const mobile = draft.fields.mobile!.value;
  return readback.replace(`mobile ${mobile}`, `mobile ${mobile.split('').join(', ')}`);
}

export interface Department { code: string; name: string; room: string; reviewNeeded: boolean; }
export function departmentFor(problem: string, age: number): Department {
  if (age < 12) return { code: 'PD', name: 'Paediatrics', room: 'Demo Room 12', reviewNeeded: true };
  if (/\b(fever|cough|body pain|weakness|sugar|blood pressure|\bbp\b)/i.test(problem))
    return { code: 'GM', name: 'General Medicine', room: 'Demo Room 14', reviewNeeded: true };
  if (/\b(rash|itching|skin)/i.test(problem)) return { code: 'DE', name: 'Dermatology', room: 'Demo Room 18', reviewNeeded: true };
  if (/\b(eye|vision)/i.test(problem)) return { code: 'OP', name: 'Ophthalmology', room: 'Demo Room 20', reviewNeeded: true };
  if (/\b(tooth|teeth|dental)/i.test(problem)) return { code: 'DN', name: 'Dental', room: 'Demo Room 21', reviewNeeded: true };
  return { code: 'GD', name: 'Registration desk review', room: 'Demo Counter 1', reviewNeeded: true };
}
