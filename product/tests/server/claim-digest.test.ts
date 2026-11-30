import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { afterEach, describe, expect, it } from 'vitest';
import { claimPackage } from '../../src/domain/claim-packages';
import { createEncounter } from '../../src/domain/model';
import { claimRecordDigest } from '../../src/server/claim-digest';
import { buildClaimPackLines } from '../../src/server/exports';
import { VisitService } from '../../src/server/visit-service';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');
const ID = 'SYN-IPD-DIGEST';
const DELIVERY = claimPackage('delivery-demo')!;
const dirs: string[] = [];
afterEach(() => { for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true }); });

function signedDelivery(path = ':memory:') {
  const service = new VisitService(path);
  service.create(createEncounter(ID, 'inpatient'), { claimPackageId: 'delivery-demo' });
  let n = 0;
  const rev = () => service.get(ID)!.encounter.revision;
  for (const [factId, value, words] of [['delivery-mode', 'Caesarean', 'Delivered by caesarean section.'], ['birth-weight', '2800 g', 'The baby weighed 2.8 kg.']]) {
    service.execute({ encounterId: ID, expectedRevision: rev(), actionId: `p${++n}`, actorRole: 'doctor',
      command: { type: 'propose', factId, kind: 'delivery_detail', value, source: { kind: 'staff_turn', id: `s${n}`, exactText: words }, actorRole: 'doctor' } });
    service.execute({ encounterId: ID, expectedRevision: rev(), actionId: `c${++n}`, actorRole: 'doctor', command: { type: 'confirm', factId, actorRole: 'doctor' } });
  }
  service.uploadAttachment({ encounterId: ID, expectedRevision: rev(), actionId: 'u', actorRole: 'mitra', id: 'delivery-record', name: 'record.png', mime: 'image/png', bytes: png });
  service.reviewAttachment({ encounterId: ID, expectedRevision: rev(), actionId: 'r', actorRole: 'mitra', id: 'delivery-record',
    values: { 'delivery-mode': 'Caesarean', 'birth-weight': '2800 g' }, reviewer: 'Demo Mitra' });
  service.acknowledgePreparedRecord({ encounterId: ID, expectedRevision: rev(), actionId: 'ack', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-1' });
  return service;
}

describe('signed record digest', () => {
  it('is stored at sign-off and equals the digest of the record as signed', () => {
    const service = signedDelivery();
    const snapshot = service.get(ID)!;
    expect(snapshot.acknowledgment?.recordDigest).toMatch(/^[0-9a-f]{64}$/);
    // The sign-off advanced the revision, but the digest leaves revision out, so it still matches.
    expect(claimRecordDigest(snapshot.encounter, snapshot.attachments, DELIVERY)).toBe(snapshot.acknowledgment?.recordDigest);
    service.close();
  });

  it('changes when any covered detail changes', () => {
    const service = signedDelivery();
    const { encounter, attachments } = service.get(ID)!;
    const base = claimRecordDigest(encounter, attachments, DELIVERY);
    const withFact = (patch: Record<string, unknown>) => ({ ...encounter, facts: encounter.facts.map(fact => fact.id === 'birth-weight' ? { ...fact, ...patch } : fact) });
    const record = attachments[0];
    const variants = [
      claimRecordDigest(withFact({ value: '2900 g' }), attachments, DELIVERY),
      claimRecordDigest(withFact({ source: { kind: 'staff_turn', id: 'x', exactText: 'The baby weighed 2.9 kg.' } }), attachments, DELIVERY),
      claimRecordDigest(encounter, [{ ...record, sha256: 'b'.repeat(64) }], DELIVERY),
      claimRecordDigest(encounter, [{ ...record, reviewFields: { ...record.reviewFields, 'birth-weight': { ...record.reviewFields!['birth-weight'], value: '2900 g' } } }], DELIVERY),
      claimRecordDigest(encounter, [{ ...record, reviewFields: { ...record.reviewFields, 'delivery-mode': { ...record.reviewFields!['delivery-mode'], reviewedBy: 'Someone else' } } }], DELIVERY),
      claimRecordDigest(encounter, attachments, { ...DELIVERY, version: 'synthetic-2' }),
      claimRecordDigest(encounter, [], DELIVERY),
    ];
    for (const variant of variants) expect(variant).not.toBe(base);
    service.close();
  });

  it('refuses export when the stored record no longer matches what was signed, even if the pack still says current', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pakka-digest-')); dirs.push(dir);
    const path = join(dir, 'visits.db');
    const service = signedDelivery(path);
    expect((await service.exportPreparedPack(ID)).bytes.length).toBeGreaterThan(0);
    // Change the stored file hash behind the application's back.
    const db = new DatabaseSync(path);
    db.prepare("UPDATE attachments SET sha256 = ? WHERE encounter_id = ?").run('c'.repeat(64), ID);
    db.close();
    expect(service.get(ID)!.outputs.claim_pack.status).toBe('current');
    expect(() => service.exportPreparedPack(ID)).toThrow(/acknowledg/i);
    service.close();
  });

  it('puts the digest in the prepared pack', () => {
    const service = signedDelivery();
    const snapshot = service.get(ID)!;
    const lines = buildClaimPackLines(snapshot, DELIVERY);
    expect(lines).toContain(`Signed record digest (SHA-256): ${snapshot.acknowledgment!.recordDigest}`);
    expect(lines).toContain('Delivery mode in the record (manually reviewed): Caesarean');
    expect(lines).toContain('Birth weight in the record (manually reviewed): 2800 g');
    expect(lines).toContain("Doctor's source words: The baby weighed 2.8 kg.");
    service.close();
  });

  it('marks an older sign-off without a digest out of date when the database opens', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pakka-digest-')); dirs.push(dir);
    const path = join(dir, 'visits.db');
    signedDelivery(path).close();
    const db = new DatabaseSync(path);
    db.prepare('UPDATE claim_acknowledgments SET record_digest = NULL').run();
    db.close();
    const reopened = new VisitService(path);
    expect(reopened.get(ID)!.outputs.claim_pack.status).toBe('stale');
    expect(() => reopened.exportPreparedPack(ID)).toThrow(/acknowledg/i);
    reopened.close();
  });
});
