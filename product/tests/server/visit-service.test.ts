import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { parseInstruction } from '../../src/domain/instructions';
import { RevisionConflict, VisitService } from '../../src/server/visit-service';

const dirs: string[] = [];

function testDatabase() {
  const dir = mkdtempSync(join(tmpdir(), 'pakka-test-'));
  dirs.push(dir);
  return join(dir, 'visits.db');
}

afterEach(() => {
  for (const dir of dirs.splice(0)) {
    const target = resolve(dir);
    if (!target.startsWith(resolve(tmpdir()) + sep) || !basename(target).startsWith('pakka-test-')) {
      throw new Error('Refusing to clean a directory outside Pakka test temp');
    }
    rmSync(target, { recursive: true, force: true });
  }
});

const source = { kind: 'staff_turn' as const, id: 'turn-1', exactText: 'Take one tablet three times daily.' };

describe('shared visit service', () => {
  it('answers from a current published instruction and saves unsupported questions for the doctor', () => {
    const path = testDatabase();
    const service = new VisitService(path);
    const id = 'SYN-IPD-QUESTIONS';
    service.create(createEncounter(id, 'inpatient'));
    const words = 'Take DemoMed 10 mg, one tablet three times a day for two days.';
    service.execute({ encounterId: id, expectedRevision: 0, actionId: 'plan', actorRole: 'doctor',
      command: { type: 'propose', factId: 'care-instruction', kind: 'clinical_instruction', value: JSON.stringify(parseInstruction(words)),
        source: { kind: 'staff_turn', id: 'plan-turn', exactText: words }, actorRole: 'doctor' } });
    service.execute({ encounterId: id, expectedRevision: 1, actionId: 'confirm-plan', actorRole: 'doctor',
      command: { type: 'confirm', factId: 'care-instruction', actorRole: 'doctor' } });
    expect(service.askCareQuestion({ encounterId: id, actionId: 'early', exactText: 'How many days?' }).kind).toBe('deferred');
    service.publishOutput(id, 'patient_playback', 2, 'publish-plan', 'doctor');
    const answer = service.askCareQuestion({ encounterId: id, actionId: 'duration', exactText: 'How many days?' });
    expect(answer).toMatchObject({ kind: 'answered', sourceText: words });
    expect(answer.answer).toContain('two days');
    const unknown = service.askCareQuestion({ encounterId: id, actionId: 'food', exactText: 'Which tablet after food?' });
    expect(unknown).toMatchObject({ kind: 'deferred', saved: true });
    expect(service.askCareQuestion({ encounterId: id, actionId: 'food', exactText: 'Which tablet after food?' })).toEqual(unknown);
    expect(() => service.askCareQuestion({ encounterId: id, actionId: 'food', exactText: 'When next?' })).toThrow(/action id/i);
    expect(service.listCareQuestions(id).map(item => item.exactText)).toEqual(['How many days?', 'Which tablet after food?']);
    service.close();

    const reopened = new VisitService(path);
    expect(reopened.listCareQuestions(id)).toHaveLength(2);
    reopened.execute({ encounterId: id, expectedRevision: 3, actionId: 'correct-plan', actorRole: 'doctor',
      command: { type: 'correct', factId: 'care-instruction', value: JSON.stringify(parseInstruction('Take DemoMed 10 mg, one tablet twice a day for two days.')),
        source: { kind: 'staff_turn', id: 'correct-turn', exactText: 'Take DemoMed 10 mg, one tablet twice a day for two days.' }, actorRole: 'doctor' } });
    expect(reopened.askCareQuestion({ encounterId: id, actionId: 'stale', exactText: 'How many times a day?' }).kind).toBe('deferred');
    reopened.resetSyntheticCase(id);
    expect(reopened.listCareQuestions(id)).toEqual([]);
    reopened.close();
  });

  it('persists a source-linked fact and audit event across reopen', () => {
    const path = testDatabase();
    const first = new VisitService(path);
    first.create(createEncounter('SYN-IPD', 'inpatient'));
    const result = first.execute({
      encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'action-1', actorRole: 'doctor',
      command: { type: 'propose', factId: 'dose', kind: 'clinical_instruction', value: 'three times daily', source, actorRole: 'doctor' }
    });
    expect(result.encounter.revision).toBe(1);
    first.close();

    const reopened = new VisitService(path);
    expect(reopened.get('SYN-IPD')?.encounter.facts.at(-1)).toMatchObject({ value: 'three times daily', source });
    expect(reopened.get('SYN-IPD')?.events).toMatchObject([{ type: 'fact.proposed', actorRole: 'doctor', factId: 'dose' }]);
    reopened.close();
  });

  it('rejects stale writes and deduplicates repeated actions', () => {
    const service = new VisitService(testDatabase());
    service.create(createEncounter('SYN-IPD', 'inpatient'));
    const envelope = {
      encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'same-action', actorRole: 'doctor' as const,
      command: { type: 'propose' as const, factId: 'dose', kind: 'clinical_instruction', value: 'three times daily', source, actorRole: 'doctor' as const }
    };
    const first = service.execute(envelope);
    expect(service.execute(envelope)).toEqual(first);
    expect(service.get('SYN-IPD')?.encounter.revision).toBe(1);
    expect(() => service.execute({ ...envelope, actionId: 'new-action' })).toThrow(RevisionConflict);
    expect(() => service.execute({ ...envelope, command: { ...envelope.command, value: 'twice daily' } })).toThrow(/action id/i);
    service.close();
  });

  it('marks an already published patient output stale after a doctor correction', () => {
    const service = new VisitService(testDatabase());
    service.create(createEncounter('SYN-IPD', 'inpatient'));
    const words = 'Take DemoMed 10 mg, one tablet three times a day for two days.';
    const instructionSource = { ...source, exactText: words };
    service.execute({
      encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'propose', actorRole: 'doctor',
      command: { type: 'propose', factId: 'care-instruction', kind: 'clinical_instruction', value: JSON.stringify(parseInstruction(words)), source: instructionSource, actorRole: 'doctor' }
    });
    service.execute({
      encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'confirm', actorRole: 'doctor',
      command: { type: 'confirm', factId: 'care-instruction', actorRole: 'doctor' }
    });
    service.publishOutput('SYN-IPD', 'patient_playback', 2, 'publish', 'doctor');
    expect(service.get('SYN-IPD')?.outputs.patient_playback.status).toBe('current');
    service.execute({
      encounterId: 'SYN-IPD', expectedRevision: 3, actionId: 'correct', actorRole: 'doctor',
      command: { type: 'correct', factId: 'care-instruction', value: 'twice daily', source: { ...source, id: 'turn-2', exactText: 'Correction: twice daily.' }, actorRole: 'doctor' }
    });
    expect(service.get('SYN-IPD')?.outputs.patient_playback.status).toBe('stale');
    expect(service.get('SYN-IPD')?.outputs.teachback.status).toBe('not_created');
    service.publishOutput('SYN-IPD', 'patient_playback', 2, 'publish', 'doctor');
    expect(service.get('SYN-IPD')?.outputs.patient_playback.status).toBe('stale');
    service.close();
  });

  it('refuses playback when a confirmed instruction lacks reviewed structured source', () => {
    const service = new VisitService(testDatabase());
    try {
      service.create(createEncounter('SYN-IPD', 'inpatient'));
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'p', actorRole: 'doctor',
        command: { type: 'propose', factId: 'care-instruction', kind: 'clinical_instruction', value: 'three times daily', source, actorRole: 'doctor' } });
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'c', actorRole: 'doctor',
        command: { type: 'confirm', factId: 'care-instruction', actorRole: 'doctor' } });
      expect(() => service.publishOutput('SYN-IPD', 'patient_playback', 2, 'pub', 'doctor')).toThrow(/structured/i);
      expect(service.get('SYN-IPD')?.outputs.patient_playback.status).toBe('not_created');
    } finally { service.close(); }
  });

  it('resets only synthetic encounter state and its audit trail', () => {
    const service = new VisitService(testDatabase());
    try {
      service.create(createEncounter('SYN-IPD', 'inpatient'));
      service.execute({
        encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'before-reset', actorRole: 'doctor',
        command: { type: 'propose', factId: 'dose', kind: 'clinical_instruction', value: 'three times daily', source, actorRole: 'doctor' }
      });
      const reset = service.resetSyntheticCase('SYN-IPD');
      expect(reset.encounter).toMatchObject({ id: 'SYN-IPD', revision: 0, facts: [] });
      expect(reset.events).toHaveLength(0);
      expect(() => service.resetSyntheticCase('REAL-001')).toThrow(/synthetic/i);
    } finally {
      service.close();
    }
  });
});
