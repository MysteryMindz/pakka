import { describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { commandResponse, getVisitResponse } from '../../src/server/http';
import { playbackResponse } from '../../src/server/http';
import { parseInstruction } from '../../src/domain/instructions';
import { VisitService } from '../../src/server/visit-service';

function withService(run: (service: VisitService) => Promise<void> | void) {
  const service = new VisitService(':memory:');
  service.create(createEncounter('SYN-IPD', 'inpatient'));
  return Promise.resolve(run(service)).finally(() => service.close());
}

const proposal = {
  encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'action-1', actorRole: 'doctor',
  command: {
    type: 'propose', factId: 'implant-size', kind: 'implant_detail', value: '3 × 18 mm',
    source: { kind: 'staff_turn', id: 'turn-1', exactText: 'Three by eighteen millimetres.' }, actorRole: 'doctor'
  }
};

function post(body: unknown): Request {
  return new Request('http://localhost/api/visits/SYN-IPD/commands', {
    method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body)
  });
}

describe('visit HTTP boundary', () => {
  it('returns a synthetic encounter and 404 for an unknown one', async () => withService(async service => {
    const found = getVisitResponse(service, 'SYN-IPD');
    expect(found.status).toBe(200);
    expect((await found.json()).encounter).toMatchObject({ id: 'SYN-IPD', revision: 0 });
    expect(getVisitResponse(service, 'missing').status).toBe(404);
  }));

  it('accepts a reviewed command and exposes the update to another read', async () => withService(async service => {
    const response = await commandResponse(service, 'SYN-IPD', post(proposal));
    expect(response.status).toBe(200);
    expect((await getVisitResponse(service, 'SYN-IPD').json()).encounter.facts.at(-1).value).toBe('3 × 18 mm');
  }));

  it('rejects malformed, stale, and mismatched commands safely', async () => withService(async service => {
    expect((await commandResponse(service, 'SYN-IPD', post({ ...proposal, command: { type: 'propose' } }))).status).toBe(422);
    expect((await commandResponse(service, 'SYN-IPD', post({ ...proposal, encounterId: 'other' }))).status).toBe(422);
    expect((await commandResponse(service, 'SYN-IPD', post(proposal))).status).toBe(200);
    const stale = await commandResponse(service, 'SYN-IPD', post({ ...proposal, actionId: 'action-2' }));
    expect(stale.status).toBe(409);
    expect((await stale.json()).currentRevision).toBe(1);
  }));

  it('publishes only the doctor-confirmed current instruction', async () => withService(async service => {
    const words = 'Take DemoMed 10 mg, one tablet three times a day for two days.';
    service.execute({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'plan', actorRole: 'doctor',
      command: { type: 'propose', factId: 'care-instruction', kind: 'clinical_instruction', value: JSON.stringify(parseInstruction(words)), source: { kind: 'staff_turn', id: 'turn', exactText: words }, actorRole: 'doctor' } });
    const url = 'http://localhost/api/visits/SYN-IPD/playback';
    const publish = (revision: number, role = 'doctor') => new Request(url, { method: 'POST', body: JSON.stringify({ expectedRevision: revision, actionId: `pub-${revision}-${role}`, actorRole: role }) });
    expect((await playbackResponse(service, 'SYN-IPD', publish(1))).status).toBe(422);
    service.execute({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'confirm-plan', actorRole: 'doctor',
      command: { type: 'confirm', factId: 'care-instruction', actorRole: 'doctor' } });
    expect((await playbackResponse(service, 'SYN-IPD', publish(2, 'patient'))).status).toBe(422);
    expect((await playbackResponse(service, 'SYN-IPD', publish(2))).status).toBe(200);
    expect(service.get('SYN-IPD')?.outputs.patient_playback.status).toBe('current');
  }));
});
