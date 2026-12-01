// Printouts: who may print what, and a record of every print. A paper copy carries patient data out of the system,
// so each one is allowed only to a role that may already see it on screen, and each one is written to the audit log
// (who, which case, which printout; never the content).
import { redirect } from 'next/navigation';
import { localized, type LocalText } from '../domain/content';
import type { SessionUser } from './auth-store';
import { authStore, getSessionUser, requireUser } from './auth';
import { dataMode } from './config';
import { contentStore } from './content-http';
import { demoService } from './demo';
import { registrationService } from './registration-demo';
import { visitLabel } from './visit-label';

type Role = SessionUser['role'];

export type PrintKind = 'care_plan' | 'summary' | 'vitals' | 'handover' | 'form' | 'token' | 'claim' | 'audit';

/** The roles that may print each kind: the same as may read it on screen. */
export const PRINT_ROLES: Record<PrintKind, readonly Role[]> = {
  care_plan: ['doctor', 'nurse', 'admin'],
  summary: ['doctor', 'nurse', 'admin'],
  vitals: ['nurse', 'doctor', 'admin'],
  handover: ['doctor', 'nurse', 'desk', 'admin'],
  form: ['nurse', 'desk', 'doctor', 'admin'],
  token: ['desk', 'nurse', 'admin'],
  claim: ['desk', 'admin'],
  audit: ['admin'],
};

export interface PrintContext { user: SessionUser; hospital: string; synthetic: boolean; printedAt: string }

/** Signs in if needed, checks the role (and the case), and records the print. Null when this role may not print it. */
export async function printAccess(kind: PrintKind, path: string, visitId?: string): Promise<PrintContext | null> {
  const session = await getSessionUser();
  if (!session) redirect(`/login?next=${encodeURIComponent(path)}`);
  const user = await requireUser(PRINT_ROLES[kind], visitId);
  if (!user) {
    authStore().audit({ user: session, visitId: visitId ?? null, action: `print.${kind}`, result: 'denied' });
    return null;
  }
  authStore().audit({ user, visitId: visitId ?? null, action: `print.${kind}`, result: 'allowed' });
  return { user, hospital: hospitalName(), synthetic: dataMode() === 'synthetic',
    printedAt: new Date().toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata' }) };
}

function hospitalName(): string {
  try {
    const data = contentStore().published('hospital').data as { name?: LocalText };
    return data.name ? localized(data.name, 'en').text : 'Hospital';
  } catch { return 'Hospital'; }
}

/** Printouts the assistant can open for a case ("IPD-001 ka care plan print karo"). `{id}` is the case. */
export const PRINT_PAGES: { kind: PrintKind; path: string; label: string; words: RegExp; needsCase: boolean }[] = [
  { kind: 'care_plan', path: '/print/care-plan/{id}', label: 'Print the care plan', words: /\b(care ?plan|prescription|parcha|medicines?|dawa|dawai)\b|पर्चा|दवा|மருந்து/iu, needsCase: true },
  { kind: 'summary', path: '/print/summary/{id}', label: 'Print the visit summary', words: /\bsummary\b|सारांश|சுருக்கம்/iu, needsCase: true },
  { kind: 'vitals', path: '/print/vitals/{id}', label: 'Print the vitals chart', words: /\b(vitals?|bp chart|chart)\b/i, needsCase: true },
  { kind: 'form', path: '/print/form/admission/{id}', label: 'Print the admission form', words: /\b(admission )?form\b|फॉर्म|படிவம்/iu, needsCase: true },
  { kind: 'token', path: '/print/token/{id}', label: 'Print the token slip', words: /\b(token|slip|parchi)\b|पर्ची|டோக்கன்/iu, needsCase: true },
  { kind: 'claim', path: '/print/claim/{id}', label: 'Print the claim checklist', words: /\b(claim|checklist)\b/i, needsCase: true },
  { kind: 'handover', path: '/print/handover', label: 'Print my handover', words: /\bhand ?over\b|हैंडओवर/iu, needsCase: false },
  { kind: 'audit', path: '/print/audit', label: 'Print the audit log', words: /\baudit\b/i, needsCase: false },
];

export const SAYS_PRINT = /\b(?:print|printout|print ?out|hard ?copy|chhapo|chhaap do|chaapo|print karo|print kar do|print nikalo|achadi|achadichu)\b|प्रिंट|छापो|அச்சிடு|பிரிண்ட்/iu;

/** Name, age, sex, token and language for a printout's header, from the visit record. */
export function patientBasics(id: string): { name: string | null; age: string | null; sex: string | null; token: string | null; department: string | null; room: string | null; language: string | null } | null {
  const snapshot = demoService().get(id);
  if (!snapshot) return null;
  const field = (name: string) => snapshot.encounter.facts.findLast(fact => fact.kind === `registration_${name}`)?.value ?? null;
  const label = visitLabel(id);
  return { name: field('name'), age: field('age'), sex: field('sex'), token: label?.token ?? null, department: label?.department ?? null, room: label?.room ?? null,
    language: field('language') ?? registrationService().get(id)?.language ?? null };
}

/** "Sunita Sharma · 52 y · female · GM-001 · SYN-IPD-001" */
export function caseLine(id: string): string {
  const basics = patientBasics(id);
  // A registration token is how staff know the visit; the long internal id is shown only for inpatient cases.
  const shownId = /^(?:SYN-)?IPD-/.test(id) || !basics?.token ? id : null;
  return [basics?.name, basics?.age ? `${basics.age} y` : null, basics?.sex, basics?.token, shownId].filter(Boolean).join(' · ');
}
