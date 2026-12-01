// Doctor worklist (docs/api-contract-auth.md A9a): today's registered visits in queue order.
import { isCareKind } from '../domain/care-plan';
import type { Intake } from '../domain/intake';
import type { LanguageCode } from '../domain/languages';
import { rangesApply } from '../domain/vitals';
import type { RegistrationService } from './registration-service';
import type { VisitService } from './visit-service';
import type { VitalsService, VitalsSummary } from './vitals-service';
import { scriptLanguage } from './worklist-english';

export interface WorklistRow {
  encounterId: string;
  token: string;
  department: string;
  room: string;
  name: string | null;
  age: string | null;
  sex: string | null;
  problem: string | null;
  status: 'waiting' | 'called' | 'seen';
  carePlan: 'none' | 'draft' | 'published' | 'stale';
  /** B10 (docs/api-contract-vitals.md V6): the latest vitals' flag, or null when none are saved. */
  vitals: VitalsSummary;
  /** B10 (docs/api-contract-intake.md): who helped and who answered; null for visits without a consent record. */
  intake: Intake | null;
  /** The language the name or problem is written in, when it is not English (the doctor may not read it). */
  language: LanguageCode | null;
  /** An automatic English version, when a provider could translate it (worklist-english.ts). */
  english?: { name: string | null; problem: string | null;
    /** How the English was made: an AI translation, or Pakka's own spelling and word list (no AI needed). */
    method?: 'ai' | 'rules'; complete?: boolean };
}

export function doctorWorklist(registrations: RegistrationService, visits: VisitService, day: string, vitals?: VitalsService): WorklistRow[] {
  return registrations.listForDay(day).map(({ record, called }) => {
    const snapshot = visits.get(record.encounterId);
    const facts = snapshot?.encounter.facts ?? record.encounter.facts;
    const field = (name: string) => facts.findLast(fact => fact.kind === `registration_${name}`)?.value ?? null;
    const hasPlan = facts.some(fact => isCareKind(fact.kind));
    const playback = snapshot?.outputs.patient_playback.status ?? 'not_created';
    const carePlan: WorklistRow['carePlan'] = !hasPlan ? 'none' : playback === 'current' ? 'published' : playback === 'stale' ? 'stale' : 'draft';
    // "Seen" once the doctor has published a care plan for this visit (even if later changed).
    const status: WorklistRow['status'] = hasPlan && playback !== 'not_created' ? 'seen' : called ? 'called' : 'waiting';
    const ageText = field('age');
    const age = ageText !== null && /^\d+$/.test(ageText) ? Number(ageText) : null;
    const vitalsSummary = vitals ? vitals.summary(record.encounterId, rangesApply(age)) : null;
    return { encounterId: record.encounterId, token: record.token, department: record.department, room: record.room,
      name: field('name'), age: field('age'), sex: field('sex'), problem: field('problem'), status, carePlan, vitals: vitalsSummary,
      intake: registrations.intakeFor(record.encounterId), language: scriptLanguage(field('problem')) ?? scriptLanguage(field('name')) };
  });
}
