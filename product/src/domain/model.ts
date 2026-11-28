export type EncounterKind = 'opd' | 'inpatient';
export type FactStatus = 'proposed' | 'confirmed' | 'conflict' | 'withdrawn';
export type SourceKind = 'patient_turn' | 'staff_turn' | 'document_review' | 'staff_entry';
export type OutputKind = 'patient_playback' | 'teachback' | 'claim_pack';

export interface SourceRef {
  kind: SourceKind;
  id: string;
  exactText?: string;
}

export interface Fact {
  id: string;
  kind: string;
  value: string;
  source: SourceRef;
  status: FactStatus;
  revision: number;
}

export interface Encounter {
  id: string;
  kind: EncounterKind;
  revision: number;
  facts: Fact[];
}

export function createEncounter(id: string, kind: EncounterKind): Encounter {
  return { id, kind, revision: 0, facts: [] };
}

// An inpatient episode may enter local claim preparation. This does not
// establish scheme eligibility, package coverage, or government approval.
export function canOpenClaim(encounter: Encounter): boolean {
  return encounter.kind === 'inpatient';
}
