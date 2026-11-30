import { describe, expect, it } from 'vitest';
import { claimPackage } from '../../src/domain/claim-packages';
import { evaluateClaim } from '../../src/domain/claims';
import { createEncounter } from '../../src/domain/model';
import { VisitService } from '../../src/server/visit-service';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');
const ID = 'SYN-IPD-900';

function caseWith(packageId: string) {
  const service = new VisitService(':memory:');
  service.create(createEncounter(ID, 'inpatient'));
  service.selectClaimPackage({ encounterId: ID, expectedRevision: 0, actionId: 'pick', ruleId: packageId, by: { name: 'Mitra Priya', role: 'desk' } });
  let n = 0;
  const rev = () => service.get(ID)!.encounter.revision;
  const fact = (factId: string, kind: string, value: string, words: string) => {
    service.execute({ encounterId: ID, expectedRevision: rev(), actionId: `p${++n}`, actorRole: 'doctor',
      command: { type: 'propose', factId, kind, value, source: { kind: 'staff_turn', id: `s${n}`, exactText: words }, actorRole: 'doctor' } });
    service.execute({ encounterId: ID, expectedRevision: rev(), actionId: `c${++n}`, actorRole: 'doctor', command: { type: 'confirm', factId, actorRole: 'doctor' } });
  };
  const doc = (id: string, values: Record<string, string>) => {
    service.uploadAttachment({ encounterId: ID, expectedRevision: rev(), actionId: `u${++n}`, actorRole: 'mitra', id, name: `${id}.png`, mime: 'image/png', bytes: png });
    service.reviewAttachment({ encounterId: ID, expectedRevision: rev(), actionId: `r${++n}`, actorRole: 'mitra', id, values, reviewer: 'Demo Mitra' });
  };
  const status = () => {
    const snapshot = service.get(ID)!;
    const result = evaluateClaim(snapshot.encounter, snapshot.attachments, claimPackage(packageId)!);
    return { ready: result.ready, ...Object.fromEntries(result.items.map(item => [item.id, item.status])) };
  };
  return { service, fact, doc, status };
}

describe('cataract package', () => {
  it('raises a laterality conflict when the operation note names the other eye', () => {
    const { service, fact, doc, status } = caseWith('cataract-iol-demo');
    expect(status()).toMatchObject({ ready: false, 'operated-eye': 'missing', 'iol-power': 'missing', 'iol-sticker': 'missing', 'operation-note': 'missing' });
    fact('operated-eye', 'procedure_detail', 'Right eye', 'Surgery was on the right eye.');
    fact('iol-power', 'implant_detail', '21.5 D', 'We implanted a 21.5 dioptre lens.');
    doc('iol-sticker', { 'iol-power': '21.5 D' });
    doc('operation-note', { 'operated-eye': 'Left eye' });
    expect(status()).toMatchObject({ ready: false, 'operation-note': 'conflict', 'iol-sticker': 'ready' });
    doc('operation-note', { 'operated-eye': 'Right eye' });
    expect(status()).toMatchObject({ ready: true });
    service.acknowledgePreparedRecord({ encounterId: ID, expectedRevision: service.get(ID)!.encounter.revision, actionId: 'ack', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-1' });
    expect(service.get(ID)!.outputs.claim_pack.status).toBe('current');
    service.close();
  });

  it('only a doctor confirms a procedure detail', () => {
    const { service } = caseWith('cataract-iol-demo');
    service.execute({ encounterId: ID, expectedRevision: 1, actionId: 'p', actorRole: 'doctor',
      command: { type: 'propose', factId: 'operated-eye', kind: 'procedure_detail', value: 'Right eye', source: { kind: 'staff_turn', id: 's', exactText: 'Right eye.' }, actorRole: 'doctor' } });
    expect(() => service.execute({ encounterId: ID, expectedRevision: 2, actionId: 'c', actorRole: 'mitra', command: { type: 'confirm', factId: 'operated-eye', actorRole: 'mitra' } })).toThrow(/doctor/i);
    service.close();
  });
});

describe('delivery package', () => {
  it('checks both fields of one record against the doctor, and a correction re-opens sign-off', () => {
    const { service, fact, doc, status } = caseWith('delivery-demo');
    fact('delivery-mode', 'delivery_detail', 'Caesarean', 'Delivered by caesarean section.');
    fact('birth-weight', 'delivery_detail', '2800 g', 'The baby weighed 2.8 kg.');
    expect(() => service.reviewAttachment({ encounterId: ID, expectedRevision: 0, actionId: 'x', actorRole: 'mitra', id: 'delivery-record',
      values: { 'delivery-mode': 'Caesarean' }, reviewer: 'Demo Mitra' })).toThrow();
    doc('delivery-record', { 'delivery-mode': 'Caesarean', 'birth-weight': '2.9 kg' });
    expect(status()).toMatchObject({ ready: false, 'delivery-record': 'conflict' });
    doc('delivery-record', { 'delivery-mode': 'caesarean section', 'birth-weight': '2800 grams' });
    expect(status()).toMatchObject({ ready: true });
    service.acknowledgePreparedRecord({ encounterId: ID, expectedRevision: service.get(ID)!.encounter.revision, actionId: 'ack', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-1' });
    service.execute({ encounterId: ID, expectedRevision: service.get(ID)!.encounter.revision, actionId: 'fix', actorRole: 'doctor',
      command: { type: 'correct', factId: 'birth-weight', value: '2900 g', source: { kind: 'staff_turn', id: 'f', exactText: 'Correction: the baby weighed 2.9 kg.' }, actorRole: 'doctor' } });
    expect(service.get(ID)!.outputs.claim_pack.status).toBe('stale');
    service.close();
  });
});
