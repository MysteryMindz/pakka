// Pre-visit summary for the doctor (docs/api-contract-summary.md). Compiled only from the visit record: every line
// says where it came from, and nothing is written by AI, so nothing can be invented.
import { currentCarePlan, formatCareItem, planBlockers } from '../domain/care-plan';
import type { Intake } from '../domain/intake';
import type { LanguageCode } from '../domain/languages';
import { rangesApply } from '../domain/vitals';
import type { AuthStore } from './auth-store';
import type { RegistrationService } from './registration-service';
import type { VisitService } from './visit-service';
import type { VitalsService } from './vitals-service';
import { staffEnglish } from './worklist-english';

/** English first for staff, the patient's own words in brackets: "Sunita Sharma (सुनीता शर्मा)". */
function forStaff(value: string, kind: 'name' | 'text'): string {
  const english = staffEnglish(value, kind);
  if (!english || english.text === value) return value;
  return `${english.text}${english.complete ? '' : ' (partly translated)'} (said: ${value})`;
}

export type SummarySource = 'registration' | 'intake' | 'vitals' | 'alert' | 'previous_visit';
export interface SummaryLine { text: string; source: SummarySource; exactText: string | null; flag: 'urgent' | 'attention' | null; }
export interface PreviousVisit { encounterId: string; day: string | null; department: string | null; problem: string | null; plan: string[]; planStatus: 'published' | 'none' | 'not_current'; }
export interface VisitSummary {
  encounterId: string;
  compiled: 'record_only';
  notice: string;
  token: string | null;
  department: string | null;
  language: LanguageCode | null;
  lines: SummaryLine[];
  previousVisits: PreviousVisit[];
}

const NOTICE = 'Compiled from the visit record only (no AI). Check each line against its source before relying on it.';
const RELATION: Record<string, string> = {
  spouse: 'spouse', parent: 'parent', child: 'son or daughter', sibling: 'brother or sister', other_relative: 'relative',
  friend: 'friend', caregiver: 'caregiver', other: 'someone else',
};

function registrationField(snapshot: ReturnType<VisitService['get']>, field: string) {
  const fact = snapshot?.encounter.facts.findLast(item => item.kind === `registration_${field}`);
  return fact ? { value: fact.value, exactText: fact.source.exactText ?? null } : null;
}

/** The published, current plan of a visit as English lines (what the patient was told), or why there is none. */
function publishedPlan(visits: VisitService, id: string): { plan: string[]; planStatus: PreviousVisit['planStatus'] } {
  const snapshot = visits.get(id);
  if (!snapshot) return { plan: [], planStatus: 'none' };
  const plan = currentCarePlan(snapshot.encounter);
  if (!plan.entries.length) return { plan: [], planStatus: 'none' };
  if (snapshot.outputs.patient_playback.status !== 'current' || planBlockers(plan).length) return { plan: [], planStatus: 'not_current' };
  return { plan: plan.entries.map(entry => formatCareItem(entry.item)), planStatus: 'published' };
}

export function visitSummary(id: string, services: { registration: RegistrationService; visits: VisitService; vitals: VitalsService; auth: AuthStore }): VisitSummary | null {
  const snapshot = services.visits.get(id);
  if (!snapshot) return null;
  const receipt = services.registration.get(id);
  const field = (name: string) => registrationField(snapshot, name);
  const lines: SummaryLine[] = [];
  const add = (text: string, source: SummarySource, exactText: string | null = null, flag: SummaryLine['flag'] = null) => lines.push({ text, source, exactText, flag });

  const name = field('name');
  const age = field('age');
  const sex = field('sex');
  if (name || age || sex) add([name ? forStaff(name.value, 'name') : null, age ? `${age.value} years` : null, sex?.value].filter(Boolean).join(', '), 'registration');
  const problem = field('problem');
  const duration = field('duration');
  if (problem) add(`Complaint: ${forStaff(problem.value, 'text')}${duration ? `, for ${forStaff(duration.value, 'text')}` : ''}.`, 'registration', [problem.exactText, duration?.exactText].filter(Boolean).join(' / ') || null);
  const location = field('location');
  if (location) add(`From: ${forStaff(location.value, 'name')}.`, 'registration', location.exactText);

  const intake: Intake | null = services.registration.intakeFor(id);
  if (intake?.representative) {
    add(`Answers given by ${intake.representative.name} (${RELATION[intake.representative.relation] ?? intake.representative.relation}), not the patient.`, 'intake', null, 'attention');
  }
  if (intake?.assistedBy) add(`Registered with help from ${intake.assistedBy.name} (${intake.assistedBy.role}).`, 'intake');

  const ageNumber = age && /^\d+$/.test(age.value) ? Number(age.value) : null;
  const vitals = services.vitals.view(id, rangesApply(ageNumber));
  for (const reading of vitals.latest) {
    const flag = reading.flag === 'urgent' ? 'urgent' : reading.flag === 'high' || reading.flag === 'low' ? 'attention' : null;
    add(`${reading.kind === 'bp' ? 'BP' : reading.kind === 'spo2' ? 'SpO2' : reading.kind === 'rr' ? 'Breathing rate' : reading.kind[0].toUpperCase() + reading.kind.slice(1)} ${reading.value} ${reading.unit}`
      + `${reading.flagText ? ` (${reading.flagText})` : ''}, recorded by ${reading.recordedBy.name}.`, 'vitals', reading.exactText, flag);
  }
  if (vitals.latest.length && !vitals.rangeChecked) add('Vitals were not checked against adult ranges (child, or age not known).', 'vitals');

  for (const alert of services.registration.listSafetyAlerts().filter(item => item.encounterId === id)) {
    add(`${alert.source === 'vitals' ? 'Vitals alert' : 'Danger phrase said'} (${alert.status}): ${alert.exactText}`, 'alert', alert.exactText, alert.status === 'pending' ? 'urgent' : 'attention');
  }

  const previousVisits = services.auth.otherVisitsOfPatient(id).slice(0, 5).map(other => {
    const record = services.registration.get(other);
    const otherSnapshot = services.visits.get(other);
    return { encounterId: other, day: record?.day ?? null, department: record?.department ?? null,
      problem: registrationField(otherSnapshot, 'problem')?.value ?? null, ...publishedPlan(services.visits, other) };
  });
  for (const visit of previousVisits) {
    add(`Earlier visit${visit.day ? ` on ${visit.day}` : ''}${visit.department ? ` (${visit.department})` : ''}: ${visit.problem ?? 'complaint not recorded'}.`
      + (visit.planStatus === 'published' ? ` Plan given: ${visit.plan.join(' ')}` : ' No current published plan.'), 'previous_visit');
  }

  return { encounterId: id, compiled: 'record_only', notice: NOTICE, token: receipt?.token ?? null, department: receipt?.department ?? null,
    language: receipt?.language ?? null, lines, previousVisits };
}
