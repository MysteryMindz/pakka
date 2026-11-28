import type { Encounter, Fact, OutputKind, SourceRef } from './model';

export type ActorRole = 'patient' | 'doctor' | 'mitra';

export type FactCommand =
  | { type: 'propose'; factId: string; kind: string; value: string; source: SourceRef; actorRole: ActorRole }
  | { type: 'confirm'; factId: string; actorRole: ActorRole }
  | { type: 'correct'; factId: string; value: string; source: SourceRef; actorRole: ActorRole };

export interface FactTransition {
  encounter: Encounter;
  invalidated: OutputKind[];
  eventType: 'fact.proposed' | 'fact.confirmed' | 'fact.corrected';
}

export function currentFact(encounter: Encounter, factId: string): Fact | undefined {
  return encounter.facts.findLast(fact => fact.id === factId);
}

function affectedOutputs(kind: string): OutputKind[] {
  if (kind === 'clinical_instruction') return ['patient_playback', 'teachback'];
  if (kind === 'implant_detail' || kind === 'claim_evidence') return ['claim_pack'];
  return [];
}

function requireDoctorForClinical(kind: string, role: ActorRole): void {
  if ((kind === 'clinical_instruction' || kind === 'implant_detail') && role !== 'doctor') {
    throw new Error('A doctor must confirm or correct clinical and implant facts');
  }
}

function validatedValue(value: string): string {
  const trimmed = value.trim();
  if (!trimmed) throw new Error('A fact value is required');
  return trimmed;
}

function validatedSource(source: SourceRef): SourceRef {
  if (!source.id.trim()) throw new Error('A source id is required');
  if ((source.kind === 'patient_turn' || source.kind === 'staff_turn') && !source.exactText?.trim()) {
    throw new Error('Spoken facts require the exact source words');
  }
  return source;
}

export function applyFactCommand(encounter: Encounter, command: FactCommand): FactTransition {
  if (!command.factId.trim()) throw new Error('A fact id is required');
  const previous = currentFact(encounter, command.factId);
  const revision = encounter.revision + 1;

  if (command.type === 'propose') {
    if (previous) throw new Error('Fact already exists; use a correction');
    const fact: Fact = {
      id: command.factId,
      kind: command.kind,
      value: validatedValue(command.value),
      source: validatedSource(command.source),
      status: 'proposed',
      revision
    };
    return {
      encounter: { ...encounter, revision, facts: [...encounter.facts, fact] },
      invalidated: affectedOutputs(fact.kind),
      eventType: 'fact.proposed'
    };
  }

  if (!previous) throw new Error('Fact does not exist');

  if (command.type === 'confirm') {
    requireDoctorForClinical(previous.kind, command.actorRole);
    if (previous.status !== 'proposed') throw new Error('Only a proposed fact can be confirmed');
    const fact: Fact = { ...previous, status: 'confirmed', revision };
    return {
      encounter: { ...encounter, revision, facts: [...encounter.facts, fact] },
      invalidated: affectedOutputs(fact.kind),
      eventType: 'fact.confirmed'
    };
  }

  requireDoctorForClinical(previous.kind, command.actorRole);
  const fact: Fact = {
    ...previous,
    value: validatedValue(command.value),
    source: validatedSource(command.source),
    status: 'proposed',
    revision
  };
  return {
    encounter: { ...encounter, revision, facts: [...encounter.facts, fact] },
    invalidated: affectedOutputs(fact.kind),
    eventType: 'fact.corrected'
  };
}
