// Saving a patient form. Everything the browser sends is checked again here: each answer must be backed by the words
// it came from (or be a "not known" the field allows), consent is decided from the exact words by rules, and only
// hospital staff can witness consent. Nothing here confirms a clinical fact: answers stay patient-reported.
import { checkAnswer, consentFrom, relationships } from '../domain/form-extract';
import { formStatus, type ConsentEntry, type FormAnswer, type FormRecord, type FormStatus, type FormTemplate } from '../domain/forms';
import { isLanguageCode, type LanguageCode } from '../domain/languages';
import type { SessionUser } from './auth-store';
import { FormConflict, formStore } from './form-store';
import { registrationService } from './registration-demo';

export class FormInputError extends Error {
  constructor(message: string) { super(message); this.name = 'FormInputError'; }
}

export { FormConflict };

const WITNESS_ROLES = ['nurse', 'doctor', 'desk'] as const;
export const canWitness = (user: SessionUser) => (WITNESS_ROLES as readonly string[]).includes(user.role);
const actor = (user: SessionUser) => ({ id: user.id, name: user.name, role: user.role });

/** "About you" from the patient's registration, when this visit has one. The patient still confirms it. */
export function registrationPrefill(template: FormTemplate, encounterId: string): Record<string, FormAnswer> {
  let facts: { kind: string; value: string; status: string; source: { exactText?: string } }[] = [];
  try { facts = registrationService().get(encounterId)?.encounter.facts ?? []; } catch { return {}; }
  const byKind: Record<string, string> = { patient_name: 'name', age: 'age', sex: 'sex', mobile: 'mobile' };
  const prefill: Record<string, FormAnswer> = {};
  for (const section of template.sections.filter(item => item.prefill === 'registration')) {
    for (const field of section.fields) {
      const fact = facts.find(item => item.kind === byKind[field.kind] && item.status !== 'withdrawn');
      if (fact?.value) prefill[field.id] = { status: 'answered', value: fact.value, exactText: fact.source.exactText ?? fact.value,
        sourceWords: fact.value, context: null, language: 'en', source: 'registration' };
    }
  }
  return prefill;
}

export interface FormView {
  formId: string;
  formVersion: number;
  status: FormStatus;
  record: FormRecord | null;
  prefill: Record<string, FormAnswer>;
  history: { revision: number; at: string; by: { name: string; role: string } }[];
}

export function formView(template: FormTemplate, encounterId: string): FormView {
  const store = formStore();
  const record = store.current(encounterId, template.id);
  return {
    formId: template.id,
    formVersion: template.version,
    status: formStatus(template, record),
    record,
    prefill: registrationPrefill(template, encounterId),
    history: store.history(encounterId, template.id, 20).map(item => ({ revision: item.revision, at: item.updatedAt, by: { name: item.updatedBy.name, role: item.updatedBy.role } })),
  };
}

function text(value: unknown, max: number): string | null {
  return typeof value === 'string' && value.trim() && value.length <= max ? value.trim() : null;
}

function parseAnswer(raw: unknown): FormAnswer {
  if (!raw || typeof raw !== 'object') throw new FormInputError('Each answer must be an object.');
  const item = raw as Record<string, unknown>;
  const status = item.status === 'answered' || item.status === 'not_known' ? item.status : null;
  const source = item.source === 'voice' || item.source === 'typed' || item.source === 'registration' ? item.source : null;
  const exactText = text(item.exactText, 600);
  if (!status || !source || !exactText || !isLanguageCode(item.language)) throw new FormInputError('An answer is missing its words, language or source.');
  const value = status === 'not_known' ? null : text(item.value, 200);
  return { status, value, exactText, sourceWords: text(item.sourceWords, 600) ?? exactText, context: text(item.context, 600),
    language: item.language as LanguageCode, source };
}

function base(template: FormTemplate, encounterId: string, user: SessionUser): Omit<FormRecord, 'revision'> {
  const current = formStore().current(encounterId, template.id);
  return {
    formId: template.id, formVersion: template.version, encounterId,
    answers: current?.answers ?? {}, confirmedSections: current?.confirmedSections ?? [],
    reviewedAt: current?.reviewedAt ?? null, consent: current?.consent ?? null,
    updatedAt: new Date().toISOString(), updatedBy: actor(user),
  };
}

/** The patient said one section is right ("That is right, next"). Every field in it needs an answer. */
export function saveSection(template: FormTemplate, encounterId: string, user: SessionUser, sectionId: unknown, rawAnswers: unknown, expectedRevision: number): FormRecord {
  const section = template.sections.find(item => item.id === sectionId);
  if (!section) throw new FormInputError('Unknown section.');
  if (!rawAnswers || typeof rawAnswers !== 'object') throw new FormInputError('Send the section answers.');
  const given = rawAnswers as Record<string, unknown>;
  const unknownKey = Object.keys(given).find(key => !section.fields.some(field => field.id === key));
  if (unknownKey) throw new FormInputError(`"${unknownKey}" is not part of this section.`);
  const prefill = registrationPrefill(template, encounterId);
  const answers: Record<string, FormAnswer> = {};
  for (const field of section.fields) {
    if (given[field.id] === undefined) throw new FormInputError(`"${field.label.en}" needs an answer before this section is saved.`);
    const answer = parseAnswer(given[field.id]);
    if (answer.source === 'registration' && prefill[field.id]?.value !== answer.value) throw new FormInputError(`"${field.label.en}" does not match the registration.`);
    const problem = checkAnswer(field, answer);
    if (problem) throw new FormInputError(problem);
    answers[field.id] = answer;
  }
  const next = base(template, encounterId, user);
  const changed = section.fields.some(field => JSON.stringify(next.answers[field.id]) !== JSON.stringify(answers[field.id]));
  return formStore().save({
    ...next,
    answers: { ...next.answers, ...answers },
    confirmedSections: next.confirmedSections.includes(section.id) ? next.confirmedSections : [...next.confirmedSections, section.id],
    // A changed answer means the read-back has to be heard again.
    reviewedAt: changed ? null : next.reviewedAt,
  }, expectedRevision);
}

/** The patient heard the read-back and said everything is correct. */
export function markReviewed(template: FormTemplate, encounterId: string, user: SessionUser, expectedRevision: number): FormRecord {
  const next = base(template, encounterId, user);
  const missing = template.sections.find(section => !next.confirmedSections.includes(section.id));
  if (missing) throw new FormInputError(`Finish "${missing.title.en}" first.`);
  return formStore().save({ ...next, reviewedAt: next.updatedAt }, expectedRevision);
}

export interface ConsentInput {
  words: unknown;
  language: unknown;
  consenter: unknown;
  representative?: unknown;
  interpreter?: unknown;
  /** Staff only: "I heard the patient say this." */
  witnessed?: unknown;
}

/**
 * Records spoken consent with the exact words. The decision comes from the words by rules; an unclear answer is
 * refused so staff talk to the patient. The hospital's signed consent form is still required.
 */
export function recordConsent(template: FormTemplate, encounterId: string, user: SessionUser, input: ConsentInput,
  machineTranslation: string | null, expectedRevision: number): FormRecord {
  if (!template.consent) throw new FormInputError('This form has no consent step.');
  const next = base(template, encounterId, user);
  if (!next.reviewedAt) throw new FormInputError('Read back the answers before consent.');
  const words = text(input.words, 500);
  if (!words || !isLanguageCode(input.language)) throw new FormInputError('Consent needs the exact words and their language.');
  const decision = consentFrom(words, input.language);
  if (decision === 'unsure') throw new FormInputError('The answer was not a clear yes or no. A staff member will talk to you.');
  if (input.consenter !== 'patient' && input.consenter !== 'representative') throw new FormInputError('Say who is giving consent.');
  let representative: ConsentEntry['representative'] = null;
  if (input.consenter === 'representative') {
    const raw = (input.representative ?? {}) as Record<string, unknown>;
    const name = text(raw.name, 80);
    if (!name || !(relationships as readonly string[]).includes(raw.relationship as string)) throw new FormInputError('Give the name and relationship of the person consenting.');
    representative = { name, relationship: raw.relationship as string };
  }
  if (input.witnessed === true && !canWitness(user)) throw new FormInputError('Only hospital staff can witness consent.');
  const consent: ConsentEntry = {
    decision, words, language: input.language, machineTranslation: input.language === 'en' ? null : machineTranslation,
    consenter: input.consenter, representative, interpreter: text(input.interpreter, 80),
    recordedAt: next.updatedAt, recordedBy: actor(user),
    witness: input.witnessed === true ? { ...actor(user), at: next.updatedAt } : null,
  };
  return formStore().save({ ...next, consent }, expectedRevision);
}

/** A nurse, doctor or desk staff member confirms they heard the recorded consent. */
export function witnessConsent(template: FormTemplate, encounterId: string, user: SessionUser, expectedRevision: number): FormRecord {
  if (!canWitness(user)) throw new FormInputError('Only a nurse, doctor or desk staff member can witness consent.');
  const next = base(template, encounterId, user);
  if (!next.consent) throw new FormInputError('No consent has been recorded yet.');
  if (next.consent.witness) throw new FormInputError('This consent already has a witness.');
  return formStore().save({ ...next, consent: { ...next.consent, witness: { ...actor(user), at: next.updatedAt } } }, expectedRevision);
}
