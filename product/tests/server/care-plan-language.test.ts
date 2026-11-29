import { randomUUID } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { VisitService } from '../../src/server/visit-service';

function doctor(service: VisitService, id: string, command: Record<string, unknown>) {
  service.execute({ encounterId: id, expectedRevision: service.get(id)!.encounter.revision, actionId: randomUUID(), actorRole: 'doctor',
    command: { ...command, actorRole: 'doctor' } as never });
}

describe('a Hindi care plan end to end (B6, P2–P7)', () => {
  it('structures Hindi dictation, keeps the doctor\'s words, plays back in reviewed English, and answers Hindi questions', () => {
    const service = new VisitService(':memory:');
    const id = 'SYN-OPD-hindi';
    service.create(createEncounter(id, 'opd'));
    const structured = service.structureCarePlan(id, { actorRole: 'doctor', language: 'hi',
      notesText: 'पैरासिटामोल 650 mg एक गोली दिन में तीन बार खाने के बाद 5 दिन तक। CBC टेस्ट आज। 5 दिन बाद फिर आना। तेल वाला खाना मत खाइए।' });
    expect(structured.items.map(item => [item.factId, item.exactText])).toEqual([
      ['care-medicine-1', 'पैरासिटामोल 650 mg एक गोली दिन में तीन बार खाने के बाद 5 दिन तक'],
      ['care-test-1', 'CBC टेस्ट आज'],
      ['care-followup-1', '5 दिन बाद फिर आना'],
    ]);
    // A Hindi "do not" sentence is not read: the doctor writes it as an English avoid item, nothing is guessed.
    expect(structured.unparsed.map(entry => entry.exactText)).toEqual(['तेल वाला खाना मत खाइए।']);
    expect(structured.items[0].medicine).toMatchObject({ name: 'पैरासिटामोल', strength: '650 mg', timesPerDay: 3, food: 'after', duration: { count: 5, unit: 'day' } });
    expect(structured.doseGuard.filter(span => span.factId === 'care-medicine-1').map(span => span.type)).toEqual(['drug', 'number', 'number', 'frequency', 'meal', 'duration']);

    for (const item of structured.items) {
      doctor(service, id, { type: 'propose', factId: item.factId, kind: item.kind, value: item.value, source: { kind: 'staff_turn', id: randomUUID(), exactText: item.exactText } });
      doctor(service, id, { type: 'confirm', factId: item.factId });
    }
    service.publishOutput(id, 'patient_playback', service.get(id)!.encounter.revision, randomUUID(), 'doctor');

    // Playback stays in reviewed English; the medicine name is the doctor's word, unchanged.
    const patient = service.carePlan(id, 'hi', 'patient');
    expect(patient.playback).toMatchObject({ status: 'current', language: 'en', languageStatus: 'awaiting_review' });
    expect(patient.playback.lines[0]).toMatchObject({ text: 'Take one tablet of पैरासिटामोल 650 mg three times a day after food for five days.', verbatim: ['पैरासिटामोल', '650 mg'] });

    // A Hindi question is understood; the answer is the confirmed plan, in English, with a notice.
    const answered = service.askCareQuestion({ encounterId: id, actionId: randomUUID(), exactText: 'दवा कितने दिन लेनी है?', language: 'hi' });
    expect(answered).toMatchObject({ kind: 'answered', language: 'en', factIds: ['care-medicine-1'],
      answer: 'The confirmed plan says to take पैरासिटामोल 650 mg for five days.', notice: expect.stringContaining('Hindi is awaiting review') });
    // Something the doctor did not say is saved for the doctor, with the reply in Hindi (a draft translation).
    const deferred = service.askCareQuestion({ encounterId: id, actionId: randomUUID(), exactText: 'क्या मैं दूध पी सकता हूँ?', language: 'hi' });
    expect(deferred).toMatchObject({ kind: 'deferred', saved: true, language: 'hi', draft: true, question: { exactText: 'क्या मैं दूध पी सकता हूँ?' } });
    expect(service.askCareQuestion({ encounterId: id, actionId: randomUUID(), exactText: 'How many days?', language: 'en' })).toMatchObject({ kind: 'answered', notice: null });
    service.close();
  });
});
