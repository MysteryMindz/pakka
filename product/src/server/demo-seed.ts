// Demo data for a synthetic judge demo, so no screen starts empty. Runs at startup only in synthetic mode, on a hosted
// demo: when the demo logins are on (PAKKA_BOOTSTRAP_DEMO_STAFF=1) or a first admin is configured
// (PAKKA_BOOTSTRAP_ADMIN_USERNAME), so an admin alone sees the whole demo. Every value goes through the same parsers and checks as
// a live patient's words, and nothing is written twice: each part runs only while its own data is missing.
import { randomUUID } from 'node:crypto';
import { consentTexts } from '../domain/consent';
import { extractAnswers } from '../domain/form-extract';
import { formTemplate, type FormAnswer } from '../domain/forms';
import { extractImplantSize } from '../domain/implant-extract';
import { packFor } from '../domain/language-packs';
import type { LanguageCode } from '../domain/languages';
import { answerRegistration, emptyRegistration, registrationFields, type RegistrationField } from '../domain/registration';
import { parseVitals } from '../domain/vitals';
import { authStore } from './auth';
import type { SessionUser } from './auth-store';
import { dataMode } from './config';
import { DEMO_ID, demoService } from './demo';
import { saveSection } from './form-service';
import { formStore } from './form-store';
import { registrationService } from './registration-demo';
import { indiaDay } from './registration-service';
import { raiseUrgentVitalsAlert, visitAge, vitalsService } from './vitals-http';
import { automateClaimWorkflow } from './workflow-automation';

type Answers = Record<RegistrationField, string>;

/** Today's outpatients: what each one said, word for word, in their own language. All fictional. */
export const DEMO_PATIENTS: { language: LanguageCode; answers: Answers; vitals?: string }[] = [
  { language: 'hi', answers: { name: 'मेरा नाम सुनीता शर्मा है', age: 'बावन', sex: 'महिला', mobile: '9000000101',
    location: 'पटना, बिहार', problem: 'बुखार और खांसी', duration: 'तीन दिन' } },
  { language: 'ta', answers: { name: 'என் பெயர் முருகன்', age: 'நாற்பத்தைந்து', sex: 'ஆண்', mobile: '9000000102',
    location: 'மதுரை, தமிழ்நாடு', problem: 'இருமல்', duration: 'இரண்டு வாரமாக' } },
  { language: 'en', answers: { name: 'My name is Ravi Kumar', age: '61', sex: 'male', mobile: '9000000103',
    location: 'Chennai, Tamil Nadu', problem: 'fever and cough', duration: '5 days' },
  // Urgent on purpose: the nurse and doctor screens open with one vitals alert to act on.
  vitals: 'BP 150 by 95, pulse 112, SpO2 89' },
  { language: 'en', answers: { name: 'My name is Anita Rao', age: '34', sex: 'female', mobile: '9000000104',
    location: 'Bengaluru, Karnataka', problem: 'headache', duration: '1 week' } },
];

/** The doctor's spoken answer on the angioplasty claim, saved but not yet confirmed (amber on the desk). */
export const DEMO_IMPLANT_WORDS = 'One drug-eluting stent, 3.0 by 28 mm.';

/** The admission form on SYN-IPD-002: the first two sections answered in Hindi; health and scheme are left to ask. */
const DEMO_FORM_ID = 'SYN-IPD-002';
const DEMO_FORM: Record<string, Record<string, string>> = {
  about: { name: 'मेरा नाम कमला देवी है', age: 'छियासठ साल', sex: 'महिला', mobile: '9000000201' },
  contact: { kin_name: 'अर्जुन', kin_relationship: 'बेटा', kin_phone: '9000000202' },
};

export interface DemoSeedResult { patients: number; alerts: number; implant: boolean; formSections: number; }

/** The demo login for a role; without the demo logins, an admin acts in its place. */
function staffUser(role: 'nurse' | 'doctor' | 'desk'): SessionUser | null {
  const users = authStore().listUsers().filter(item => !item.disabled);
  const user = users.find(item => item.role === role) ?? users.find(item => item.role === 'admin');
  return user ? { kind: 'staff', id: user.id, username: user.username, name: user.name, role: user.role, mustChangePassword: false } : null;
}

function seedOutpatients(day: string): { patients: number; alerts: number } {
  const registrations = registrationService();
  if (registrations.listForDay(day).length) return { patients: 0, alerts: 0 };
  const nurse = staffUser('nurse');
  let alerts = 0;
  for (const [index, patient] of DEMO_PATIENTS.entries()) {
    const pack = packFor(patient.language);
    let draft = emptyRegistration();
    for (const field of registrationFields) {
      draft = answerRegistration(draft, field, patient.answers[field], { pack, language: patient.language });
      if (draft.error || draft.warning) throw new Error(`Demo patient ${index + 1}: the ${field} answer was refused`);
    }
    const session = registrations.createSession({ language: patient.language, draft });
    registrations.recordConsent({ sessionId: session.id, version: consentTexts[patient.language].version, language: patient.language });
    const receipt = registrations.registerSession({ sessionId: session.id, actionId: `demo-seed-${day}-${index + 1}`, syntheticAcknowledged: true });
    // Every registration has a patient account (A6). Its one-time password is not kept: the desk can reset it.
    authStore().createPatientForVisit(receipt.encounterId, draft.fields.name!.value);
    if (patient.vitals && nurse) {
      // The nurse screen sends back the readings it showed; here they are the parse of the same words.
      const age = visitAge(receipt.encounterId);
      const { record } = vitalsService().save({ encounterId: receipt.encounterId, exactText: patient.vitals,
        readings: parseVitals(patient.vitals, age).readings, actionId: `demo-seed-vitals-${day}-${index + 1}`, age,
        by: { name: nurse.name, role: nurse.role } });
      if (raiseUrgentVitalsAlert(receipt.encounterId, record)) alerts += 1;
    }
  }
  return { patients: DEMO_PATIENTS.length, alerts };
}

function seedImplantAnswer(): boolean {
  const service = demoService();
  const visit = service.get(DEMO_ID);
  if (!visit || visit.encounter.facts.some(fact => fact.id === 'implant-size')) return false;
  const proposal = extractImplantSize(DEMO_IMPLANT_WORDS);
  if (!proposal) throw new Error('The demo stent answer was not read as a stent size');
  service.execute({ encounterId: DEMO_ID, expectedRevision: visit.encounter.revision, actionId: `demo-seed-implant-${randomUUID()}`,
    actorRole: 'doctor', command: { type: 'propose', factId: 'implant-size', kind: 'implant_detail', value: proposal.value,
      source: { kind: 'staff_turn', id: `demo-seed-implant`, exactText: proposal.source }, actorRole: 'doctor' } });
  // As after any saved claim change: the next step (the doctor confirms the words) becomes a task, sent by the desk.
  const desk = staffUser('desk');
  const saved = service.get(DEMO_ID);
  if (desk && saved) automateClaimWorkflow(saved, desk);
  return true;
}

function seedAdmissionForm(): number {
  const template = formTemplate('admission');
  const nurse = staffUser('nurse');
  if (!template || !nurse || !demoService().get(DEMO_FORM_ID) || formStore().current(DEMO_FORM_ID, template.id)) return 0;
  let revision = 0;
  let saved = 0;
  for (const [sectionId, spoken] of Object.entries(DEMO_FORM)) {
    const section = template.sections.find(item => item.id === sectionId)!;
    const answers: Record<string, FormAnswer> = {};
    for (const [fieldId, words] of Object.entries(spoken)) {
      const proposal = extractAnswers(section, words, 'hi', { fieldId, candidate: null })[0];
      if (proposal?.status !== 'heard' || !proposal.value) throw new Error(`Demo form: "${fieldId}" was not read from its words`);
      answers[fieldId] = { status: 'answered', value: proposal.value, exactText: words, sourceWords: proposal.sourceWords,
        context: null, language: 'hi', source: 'voice' };
    }
    revision = saveSection(template, DEMO_FORM_ID, nurse, sectionId, answers, revision).revision;
    saved += 1;
  }
  return saved;
}

/** Fills an empty synthetic demo. Returns what it added (all zero when everything was already there). */
export function seedDemoData(env: Record<string, string | undefined> = process.env): DemoSeedResult | null {
  const hostedDemo = env.PAKKA_BOOTSTRAP_DEMO_STAFF?.trim() === '1' || Boolean(env.PAKKA_BOOTSTRAP_ADMIN_USERNAME?.trim());
  if (!hostedDemo || dataMode() !== 'synthetic') return null;
  const outpatients = seedOutpatients(indiaDay());
  return { ...outpatients, implant: seedImplantAnswer(), formSections: seedAdmissionForm() };
}
