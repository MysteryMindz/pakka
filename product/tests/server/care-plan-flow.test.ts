import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import type { StructuredItemView } from '../../src/domain/care-plan-view';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const NOTES = 'Viral fever. Tab Paracetamol 500 mg one tablet three times a day after food for 5 days. '
  + 'Amoxicillin 500 mg 1-0-1 for 1 week. CBC and urine routine today. Come back if fever is above 102 or you see a rash. '
  + 'Avoid oily food. Review after 5 days in Room 14.';

function doctorCommand(service: VisitService, id: string, command: Record<string, unknown>) {
  const revision = service.get(id)!.encounter.revision;
  return service.execute({ encounterId: id, expectedRevision: revision, actionId: randomUUID(), actorRole: 'doctor',
    command: { ...command, actorRole: 'doctor' } as never });
}

function proposeAll(service: VisitService, id: string, items: StructuredItemView[]) {
  for (const item of items) {
    doctorCommand(service, id, { type: 'propose', factId: item.factId, kind: item.kind, value: item.value,
      source: { kind: 'staff_turn', id: randomUUID(), exactText: item.exactText } });
  }
}

describe('care plan core loop (P2 → P3 → P4)', () => {
  it('structures dictation, needs every item confirmed, publishes, and goes stale on a correction', () => {
    const service = new VisitService(':memory:');
    const id = 'SYN-OPD-flow';
    service.create(createEncounter(id, 'opd'));

    const structured = service.structureCarePlan(id, { actorRole: 'doctor', notesText: NOTES, language: 'en' });
    expect(structured.items.map(item => item.factId)).toEqual([
      'care-medicine-1', 'care-medicine-2', 'care-test-1', 'care-test-2', 'care-warning-1', 'care-avoid-1', 'care-followup-1',
    ]);
    expect(structured.items[1].medicine).toMatchObject({ schedule: '1-0-1', slots: { morning: true, afternoon: false, night: true },
      duration: { count: 1, unit: 'week', text: '1 week' } });
    expect(structured.items[0].medicine?.slots).toBeNull();
    expect(structured.items[2].test).toEqual({ name: 'CBC', when: 'today' });
    expect(structured.unparsed.map(entry => entry.exactText)).toEqual(['Viral fever.']);
    expect(structured.doseGuard.filter(span => span.factId === 'care-medicine-1').map(span => span.type))
      .toEqual(['drug', 'number', 'number', 'frequency', 'meal', 'duration']);
    expect(service.get(id)!.encounter.facts).toHaveLength(0); // structure writes nothing

    proposeAll(service, id, structured.items);
    const before = service.carePlan(id, 'en', 'doctor');
    expect(before.allConfirmed).toBe(false);
    expect(before.blockers).toHaveLength(7);
    expect(() => service.publishOutput(id, 'patient_playback', before.revision, randomUUID(), 'doctor')).toThrow(/not ready/);

    for (const item of structured.items) doctorCommand(service, id, { type: 'confirm', factId: item.factId });
    const ready = service.carePlan(id, 'en', 'doctor');
    expect(ready).toMatchObject({ allConfirmed: true, blockers: [] });
    service.publishOutput(id, 'patient_playback', ready.revision, randomUUID(), 'doctor');

    const patient = service.carePlan(id, 'hi', 'patient');
    expect(patient.items).toEqual([]);
    expect(patient.playback).toMatchObject({ status: 'current', language: 'en', languageStatus: 'awaiting_review' });
    expect(patient.playback.lines[0]).toMatchObject({
      factId: 'care-medicine-1', kind: 'care_medicine',
      text: 'Take one tablet of Paracetamol 500 mg three times a day after food for five days.',
      spokenText: 'Take one tablet of Paracetamol 500 milligrams three times a day after food for five days.',
      verbatim: ['Paracetamol', '500 mg'],
      medicine: { name: 'Paracetamol', food: 'after', slots: null, duration: { text: '5 days' } },
    });
    expect(patient.playback.lines[2]).not.toHaveProperty('medicine');
    expect(patient.playback.lines).toHaveLength(7);

    // P7: questions are answered only from the published plan; Hindi questions go to the doctor in Phase 2.
    const asked = (exactText: string, language: 'en' | 'hi' = 'en') => service.askCareQuestion({ encounterId: id, actionId: randomUUID(), exactText, language });
    expect(asked('Which tablet after food?')).toMatchObject({ kind: 'answered', factIds: ['care-medicine-1'], saved: false });
    expect(asked('खाने के बाद कौन सी गोली?', 'hi')).toMatchObject({ kind: 'deferred', saved: true });
    expect(asked('Can I drink tea?')).toMatchObject({ kind: 'deferred', saved: true });

    // P5: the patient repeats the plan back in their own words; the doctor view compares it per medicine.
    const playbackRevision = service.carePlan(id, 'en', 'patient').playback.sourceRevision!;
    const words = 'paracetamol 500 one tablet twice a day after food for 5 days';
    const attempt = (text: string) => ({ type: 'propose', factId: 'teachback-attempt', kind: 'teachback_attempt',
      value: JSON.stringify({ text, language: 'en', playbackRevision }), source: { kind: 'patient_turn', id: randomUUID(), exactText: words }, actorRole: 'patient' });
    const patientCommand = (command: Record<string, unknown>) => service.execute({ encounterId: id,
      expectedRevision: service.get(id)!.encounter.revision, actionId: randomUUID(), actorRole: 'patient', command: command as never });
    expect(() => patientCommand(attempt('something else entirely'))).toThrow(/exact words/);
    patientCommand(attempt(words));
    const checked = service.carePlan(id, 'en', 'doctor');
    expect(checked.playback.status).toBe('current'); // a repeat-back does not make playback stale
    expect(checked.teachback).toMatchObject({ status: 'current', result: 'difference', resultText: 'Difference for doctor review',
      attempt: { exactText: words, language: 'en', at: expect.any(String) } });
    expect(checked.teachback.status === 'current' && checked.teachback.perMedicine.find(entry => entry.factId === 'care-medicine-1')?.different).toEqual(['frequency']);

    // The doctor re-words one medicine; the old playback must disappear, not linger.
    const reworded = service.structureCarePlan(id, { actorRole: 'doctor', notesText: 'Tab Paracetamol 500 mg one tablet twice a day after food for 5 days', language: 'en' }).items[0];
    doctorCommand(service, id, { type: 'correct', factId: 'care-medicine-1', value: reworded.value,
      source: { kind: 'staff_turn', id: randomUUID(), exactText: reworded.exactText } });
    const stale = service.carePlan(id, 'en', 'patient');
    expect(stale.playback).toMatchObject({ status: 'stale', lines: [] });
    expect(stale.teachback).toMatchObject({ status: 'stale', perMedicine: [] });
    expect(asked('Which tablet after food?')).toMatchObject({ kind: 'deferred' }); // never answered from a stale plan
    expect(service.carePlan(id, 'en', 'doctor').blockers).toEqual(['care-medicine-1: not yet confirmed by the doctor']);
    service.close();
  });

  it('withdraws an item, keeps numbering past it, and refuses non-doctors and other languages', () => {
    const service = new VisitService(':memory:');
    const id = 'SYN-OPD-withdraw';
    service.create(createEncounter(id, 'opd'));
    const [medicine] = service.structureCarePlan(id, { actorRole: 'doctor', notesText: 'Cetirizine 10 mg once daily for 5 days', language: 'en' }).items;
    proposeAll(service, id, [medicine]);
    doctorCommand(service, id, { type: 'withdraw', factId: medicine.factId });
    expect(service.carePlan(id, 'en', 'doctor').items).toEqual([]);
    const next = service.structureCarePlan(id, { actorRole: 'doctor', notesText: 'Cetirizine 10 mg once daily for 3 days', language: 'en' });
    expect(next.items[0].factId).toBe('care-medicine-2');
    expect(() => service.structureCarePlan(id, { actorRole: 'patient', notesText: 'x', language: 'en' })).toThrow(/doctor/);
    expect(() => service.structureCarePlan(id, { actorRole: 'doctor', notesText: 'x', language: 'fr' })).toThrow(/Unsupported language/);
    expect(() => service.structureCarePlan('SYN-OPD-missing', { actorRole: 'doctor', notesText: 'x', language: 'en' })).toThrow('Visit not found');
    service.close();
  });

  it('opens a visit created by registration in the visit engine (shared database)', () => {
    const path = join(tmpdir(), `pakka-${randomUUID()}.db`);
    const registration = new RegistrationService(path);
    const visits = new VisitService(path);
    try {
      const receipt = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true, answers: {
        name: 'Ramesh Nayak', age: '45', sex: 'male', mobile: '9841023456', location: 'Ganjam Odisha', problem: 'Fever', duration: '3 days' } });
      expect(visits.get(receipt.encounterId)?.encounter.kind).toBe('opd');
      expect(visits.carePlan(receipt.encounterId, 'en', 'doctor').playback.status).toBe('not_created');

      // Regression: resetting registrations used to fail once a visit had care-plan rows (foreign keys).
      const [item] = visits.structureCarePlan(receipt.encounterId, { actorRole: 'doctor', notesText: 'Cetirizine 10 mg once daily for 5 days', language: 'en' }).items;
      proposeAll(visits, receipt.encounterId, [item]);
      doctorCommand(visits, receipt.encounterId, { type: 'confirm', factId: item.factId });
      visits.publishOutput(receipt.encounterId, 'patient_playback', visits.get(receipt.encounterId)!.encounter.revision, randomUUID(), 'doctor');
      visits.askCareQuestion({ encounterId: receipt.encounterId, actionId: randomUUID(), exactText: 'Can I drink tea?' });
      registration.resetSyntheticRegistrations();
      expect(visits.get(receipt.encounterId)).toBeNull();
      expect(registration.list()).toEqual([]);
    } finally {
      registration.close();
      visits.close();
      rmSync(path, { force: true });
    }
  });
});
