// Doctor worklist (docs/api-contract-auth.md A9a): today's registered visits in queue order.
import { isCareKind } from '../domain/care-plan';
import type { RegistrationService } from './registration-service';
import type { VisitService } from './visit-service';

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
}

export function doctorWorklist(registrations: RegistrationService, visits: VisitService, day: string): WorklistRow[] {
  return registrations.listForDay(day).map(({ record, called }) => {
    const snapshot = visits.get(record.encounterId);
    const facts = snapshot?.encounter.facts ?? record.encounter.facts;
    const field = (name: string) => facts.findLast(fact => fact.kind === `registration_${name}`)?.value ?? null;
    const hasPlan = facts.some(fact => isCareKind(fact.kind));
    const playback = snapshot?.outputs.patient_playback.status ?? 'not_created';
    const carePlan: WorklistRow['carePlan'] = !hasPlan ? 'none' : playback === 'current' ? 'published' : playback === 'stale' ? 'stale' : 'draft';
    // "Seen" once the doctor has published a care plan for this visit (even if later changed).
    const status: WorklistRow['status'] = hasPlan && playback !== 'not_created' ? 'seen' : called ? 'called' : 'waiting';
    return { encounterId: record.encounterId, token: record.token, department: record.department, room: record.room,
      name: field('name'), age: field('age'), sex: field('sex'), problem: field('problem'), status, carePlan };
  });
}
