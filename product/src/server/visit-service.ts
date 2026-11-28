import { resolve } from 'node:path';
import { applyFactCommand, type ActorRole, type FactCommand } from '../domain/commands';
import { currentFact } from '../domain/commands';
import { readInstruction } from '../domain/instructions';
import type { Encounter, OutputKind } from '../domain/model';
import { RevisionConflict, VisitStore, type VisitSnapshot } from './store';

export { RevisionConflict };

export interface CommandEnvelope {
  encounterId: string;
  expectedRevision: number;
  actionId: string;
  actorRole: ActorRole;
  command: FactCommand;
}

export interface CommandResult {
  encounter: Encounter;
  invalidated: OutputKind[];
  eventId: string;
}

export class VisitService {
  private readonly store: VisitStore;

  constructor(path = resolve(process.cwd(), 'data', 'pakka.db')) {
    this.store = new VisitStore(path);
  }

  close(): void { this.store.close(); }
  create(encounter: Encounter): void { this.store.create(encounter); }
  get(id: string): VisitSnapshot | null { return this.store.get(id); }
  resetSyntheticCase(id: string): VisitSnapshot { return this.store.resetSyntheticCase(id); }

  execute(envelope: CommandEnvelope): CommandResult {
    if (envelope.actorRole !== envelope.command.actorRole) throw new Error('Actor role mismatch');
    if (!envelope.actionId.trim()) throw new Error('Action ID required');
    return this.store.run(
      envelope.encounterId,
      envelope.expectedRevision,
      envelope.actionId,
      JSON.stringify(envelope),
      envelope.actorRole,
      envelope.command.factId,
      `fact.${envelope.command.type === 'propose' ? 'proposed' : envelope.command.type === 'confirm' ? 'confirmed' : 'corrected'}`,
      encounter => applyFactCommand(encounter, envelope.command)
    );
  }

  publishOutput(id: string, kind: OutputKind, expectedRevision: number, actionId: string, actorRole: ActorRole): CommandResult {
    if (kind !== 'patient_playback') throw new Error('Only patient playback publication is available in the core service');
    const result = this.store.run(
      id, expectedRevision, actionId,
      JSON.stringify({ id, kind, expectedRevision, actionId, actorRole }),
      actorRole, null, 'output.published',
      encounter => {
        const fact = currentFact(encounter, 'care-instruction');
        if (actorRole !== 'doctor' || !fact || fact.kind !== 'clinical_instruction' || fact.status !== 'confirmed')
          throw new Error('A doctor-confirmed clinical instruction is required');
        const instruction = readInstruction(fact.value);
        if (!instruction || instruction.exactText !== fact.source.exactText)
          throw new Error('A structured instruction with its exact source is required');
        return { encounter: { ...encounter, revision: encounter.revision + 1 }, invalidated: [], published: [kind] };
      }
    );
    return result;
  }
}
