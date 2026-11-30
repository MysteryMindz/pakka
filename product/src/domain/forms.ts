// Patient forms as data (seed/forms/*.json). A form is sections of fields; every field has a spoken question in each
// language and a kind that decides how an answer is understood. Adding a form means adding a template, not a screen.
import admission from '../../seed/forms/admission.json';
import { languageCodes, type LanguageCode } from './languages';

export const formFieldKinds = ['patient_name', 'person_name', 'age', 'sex', 'mobile', 'relationship', 'medicine_list', 'allergy', 'yes_no'] as const;
export type FormFieldKind = typeof formFieldKinds[number];
export type Localized = Record<LanguageCode, string>;

export interface FormField {
  id: string;
  kind: FormFieldKind;
  label: Localized;
  question: Localized;
  /** Asked when Pakka heard a possible answer but was not sure; `{candidate}` is replaced. */
  confirmQuestion?: Localized;
  /** "I don't know" is a valid answer, saved as "not known" for staff to check. */
  allowUnknown: boolean;
  note?: Localized;
}

export interface FormSection {
  id: string;
  title: Localized;
  summary: Localized;
  /** One question for the whole section; fields it does not fill are then asked one by one. */
  prompt: Localized;
  /** `registration`: filled from the patient's registration when one exists. */
  prefill: 'registration' | null;
  fields: FormField[];
}

export interface FormTemplate {
  id: string;
  version: number;
  appliesTo: 'inpatient' | 'any';
  title: Localized;
  eyebrow: Localized;
  minutes: number;
  sections: FormSection[];
  consent: { question: Localized; note: Localized } | null;
}

function fail(id: string, path: string): never {
  throw new Error(`Form template ${id}: invalid or missing ${path}`);
}

const idPattern = /^[a-z][a-z0-9_]{1,40}$/;

function localized(id: string, path: string, value: unknown): Localized {
  if (!value || typeof value !== 'object') fail(id, path);
  const record = value as Record<string, unknown>;
  for (const code of languageCodes) {
    const text = record[code];
    if (typeof text !== 'string' || !text.trim() || text.length > 600) fail(id, `${path}.${code}`);
  }
  return Object.fromEntries(languageCodes.map(code => [code, (record[code] as string).trim()])) as Localized;
}

/** Validates untrusted template JSON. Throws with the first invalid path. */
export function parseFormTemplate(data: unknown): FormTemplate {
  if (!data || typeof data !== 'object') throw new Error('Form template: not an object');
  const raw = data as Record<string, unknown>;
  const id = typeof raw.id === 'string' && idPattern.test(raw.id) ? raw.id : fail(String(raw.id), 'id');
  if (!Number.isInteger(raw.version) || (raw.version as number) < 1) fail(id, 'version');
  if (raw.appliesTo !== 'inpatient' && raw.appliesTo !== 'any') fail(id, 'appliesTo');
  if (!Array.isArray(raw.sections) || !raw.sections.length) fail(id, 'sections');
  const seen = new Set<string>();
  const sections = (raw.sections as unknown[]).map((item, index): FormSection => {
    const section = (item && typeof item === 'object' ? item : fail(id, `sections[${index}]`)) as Record<string, unknown>;
    const sectionId = typeof section.id === 'string' && idPattern.test(section.id) ? section.id : fail(id, `sections[${index}].id`);
    if (seen.has(sectionId)) fail(id, `sections[${index}].id (duplicate)`);
    seen.add(sectionId);
    if (section.prefill !== undefined && section.prefill !== 'registration') fail(id, `${sectionId}.prefill`);
    if (!Array.isArray(section.fields) || !section.fields.length) fail(id, `${sectionId}.fields`);
    const fields = (section.fields as unknown[]).map((entry, fieldIndex): FormField => {
      const field = (entry && typeof entry === 'object' ? entry : fail(id, `${sectionId}.fields[${fieldIndex}]`)) as Record<string, unknown>;
      const fieldId = typeof field.id === 'string' && idPattern.test(field.id) ? field.id : fail(id, `${sectionId}.fields[${fieldIndex}].id`);
      if (seen.has(fieldId)) fail(id, `${fieldId} (duplicate id)`);
      seen.add(fieldId);
      if (!(formFieldKinds as readonly string[]).includes(field.kind as string)) fail(id, `${fieldId}.kind`);
      const confirmQuestion = field.confirmQuestion === undefined ? undefined : localized(id, `${fieldId}.confirmQuestion`, field.confirmQuestion);
      if (confirmQuestion && !languageCodes.every(code => confirmQuestion[code].includes('{candidate}'))) fail(id, `${fieldId}.confirmQuestion ({candidate})`);
      return {
        id: fieldId,
        kind: field.kind as FormFieldKind,
        label: localized(id, `${fieldId}.label`, field.label),
        question: localized(id, `${fieldId}.question`, field.question),
        ...(confirmQuestion ? { confirmQuestion } : {}),
        allowUnknown: field.allowUnknown === true,
        ...(field.note === undefined ? {} : { note: localized(id, `${fieldId}.note`, field.note) }),
      };
    });
    return {
      id: sectionId,
      title: localized(id, `${sectionId}.title`, section.title),
      summary: localized(id, `${sectionId}.summary`, section.summary),
      prompt: localized(id, `${sectionId}.prompt`, section.prompt),
      prefill: section.prefill === 'registration' ? 'registration' : null,
      fields,
    };
  });
  const consentRaw = raw.consent as Record<string, unknown> | undefined;
  return {
    id,
    version: raw.version as number,
    appliesTo: raw.appliesTo,
    title: localized(id, 'title', raw.title),
    eyebrow: localized(id, 'eyebrow', raw.eyebrow),
    minutes: Number.isInteger(raw.minutes) && (raw.minutes as number) > 0 ? raw.minutes as number : fail(id, 'minutes'),
    sections,
    consent: consentRaw === undefined ? null : {
      question: localized(id, 'consent.question', consentRaw.question),
      note: localized(id, 'consent.note', consentRaw.note),
    },
  };
}

export const formTemplates: readonly FormTemplate[] = [parseFormTemplate(admission)];

export function formTemplate(id: string): FormTemplate | null {
  return formTemplates.find(template => template.id === id) ?? null;
}

export function formField(template: FormTemplate, fieldId: string): { section: FormSection; field: FormField } | null {
  for (const section of template.sections) {
    const field = section.fields.find(item => item.id === fieldId);
    if (field) return { section, field };
  }
  return null;
}

/** Whether a visit may have this form: an admission form belongs to an inpatient case. */
export function formAppliesTo(template: FormTemplate, visitId: string): boolean {
  return template.appliesTo === 'any' || /^(SYN-)?IPD-/.test(visitId);
}

// ---- Answers -----------------------------------------------------------------------------------

/** How an answer reached the form. A typed answer is still the patient's (or a helper's) own entry. */
export type AnswerSource = 'voice' | 'typed' | 'registration';

export interface FormAnswer {
  /** `not_known`: the patient said they do not know; staff check it. Never a guess. */
  status: 'answered' | 'not_known';
  /** Canonical value (`male`, `son`, `yes`, a 10-digit number, words copied from the answer); null when not known. */
  value: string | null;
  /** The patient's exact words for this answer (the typed text for a typed answer). */
  exactText: string;
  /** The words in `exactText` the value came from. */
  sourceWords: string;
  /** Earlier words a yes/no confirmation refers to ("I think … penicillin"), when the answer was a confirmation. */
  context: string | null;
  language: LanguageCode;
  source: AnswerSource;
}

export type ConsentDecision = 'agreed' | 'declined';

export interface ConsentEntry {
  decision: ConsentDecision;
  /** Exactly what was said, in the language it was said in. */
  words: string;
  language: LanguageCode;
  /** A machine translation for staff, labelled as such; null when none was available. */
  machineTranslation: string | null;
  consenter: 'patient' | 'representative';
  representative: { name: string; relationship: string } | null;
  interpreter: string | null;
  recordedAt: string;
  recordedBy: { id: string; name: string; role: string };
  witness: { id: string; name: string; role: string; at: string } | null;
}

export interface FormRecord {
  formId: string;
  formVersion: number;
  encounterId: string;
  revision: number;
  answers: Record<string, FormAnswer>;
  /** Sections the patient said were correct ("That is right, next"). */
  confirmedSections: string[];
  /** Set when the patient heard the read-back and said everything was correct. */
  reviewedAt: string | null;
  consent: ConsentEntry | null;
  updatedAt: string;
  updatedBy: { id: string; name: string; role: string };
}

export type FormStatus = 'not_started' | 'in_progress' | 'awaiting_consent' | 'awaiting_witness' | 'complete';

export function formStatus(template: FormTemplate, record: FormRecord | null): FormStatus {
  if (!record) return 'not_started';
  const allSections = template.sections.every(section => record.confirmedSections.includes(section.id));
  if (!allSections || !record.reviewedAt) return 'in_progress';
  if (!template.consent) return 'complete';
  if (!record.consent) return 'awaiting_consent';
  // A declined consent is complete as a record: staff take it from there.
  if (record.consent.decision === 'agreed' && !record.consent.witness) return 'awaiting_witness';
  return 'complete';
}

/** Which section the patient should do next, or null when every section is confirmed. */
export function nextSection(template: FormTemplate, record: FormRecord | null): FormSection | null {
  return template.sections.find(section => !record?.confirmedSections.includes(section.id)) ?? null;
}
