import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { RevisionConflict, VisitService } from '../../src/server/visit-service';

const paths: string[] = [];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');
function databasePath() {
  const dir = mkdtempSync(join(tmpdir(), 'pakka-attachment-test-'));
  paths.push(dir);
  return join(dir, 'visits.db');
}
afterEach(() => {
  for (const dir of paths.splice(0)) {
    const target = resolve(dir);
    if (!target.startsWith(resolve(tmpdir()) + sep) || !basename(target).startsWith('pakka-attachment-test-')) throw new Error('Unsafe test cleanup target');
    rmSync(target, { recursive: true, force: true });
  }
});

describe('synthetic attachment storage', () => {
  it('persists actual bytes, requires review, and clears review on replacement', () => {
    const path = databasePath();
    let service = new VisitService(path);
    try {
    service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' });
    const input = { encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'upload-1', actorRole: 'mitra' as const,
      id: 'stent-label', name: 'synthetic-sticker.png', mime: 'image/png', bytes: png };
    const first = service.uploadAttachment(input);
    expect(first.encounter.revision).toBe(1);
    expect(service.uploadAttachment(input)).toEqual(first);
    expect(service.get('SYN-IPD')?.attachments[0]).toMatchObject({ id: 'stent-label', reviewedValue: null, bytes: png.length });
    expect(service.getAttachment('SYN-IPD', 'stent-label')?.bytes).toEqual(png);
    service.close();

    service = new VisitService(path);
    expect(service.getAttachment('SYN-IPD', 'stent-label')?.bytes).toEqual(png);
    service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'review-1', actorRole: 'mitra',
      id: 'stent-label', reviewedValue: '3 × 28 mm', reviewer: 'Demo Mitra' });
    expect(service.get('SYN-IPD')?.attachments[0]).toMatchObject({ reviewedValue: '3 × 28 mm', reviewedBy: 'Demo Mitra' });
    service.uploadAttachment({ ...input, expectedRevision: 2, actionId: 'upload-2', name: 'replacement.png' });
    expect(service.get('SYN-IPD')?.attachments[0]).toMatchObject({ name: 'replacement.png', reviewedValue: null });
    service.removeAttachment({ encounterId: 'SYN-IPD', expectedRevision: 3, actionId: 'remove-1', actorRole: 'mitra', id: 'stent-label' });
    expect(service.get('SYN-IPD')?.attachments).toEqual([]);
    expect(service.getAttachment('SYN-IPD', 'stent-label')).toBeNull();
    } finally { try { service.close(); } catch { /* already closed during reopen */ } }
  });

  it('rejects stale, non-synthetic and non-Mitra operations', () => {
    const service = new VisitService(databasePath());
    try {
      service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' });
      service.create(createEncounter('REAL-1', 'inpatient'));
      const input = { encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'upload-1', actorRole: 'mitra' as const,
        id: 'stent-label', name: 'synthetic-sticker.png', mime: 'image/png', bytes: png };
      expect(() => service.uploadAttachment({ ...input, actorRole: 'doctor' })).toThrow(/Mitra/i);
      expect(() => service.uploadAttachment({ ...input, encounterId: 'REAL-1' })).toThrow(/synthetic/i);
      service.uploadAttachment(input);
      expect(() => service.uploadAttachment({ ...input, actionId: 'upload-2' })).toThrow(RevisionConflict);
      expect(() => service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'review-bad', actorRole: 'mitra', id: 'stent-label', reviewedValue: '3 × 28 mm', reviewer: '' })).toThrow(/reviewer/i);
    } finally { service.close(); }
  });

  it('keeps doctor corrections writable after an attachment review', () => {
    const service = new VisitService(databasePath());
    try {
      service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' });
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'p1', actorRole: 'doctor',
        command: { type: 'propose', factId: 'implant-size', kind: 'implant_detail', value: '3 × 18 mm',
          source: { kind: 'staff_turn', id: 't1', exactText: 'We placed a 3 by 18 mm stent.' }, actorRole: 'doctor' } });
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'c1', actorRole: 'doctor',
        command: { type: 'confirm', factId: 'implant-size', actorRole: 'doctor' } });
      service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: 2, actionId: 'u1', actorRole: 'mitra',
        id: 'stent-label', name: 'label.png', mime: 'image/png', bytes: png });
      service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 3, actionId: 'r1', actorRole: 'mitra',
        id: 'stent-label', reviewedValue: '3 × 28 mm', reviewer: 'Demo Mitra' });
      const corrected = service.execute({ encounterId: 'SYN-IPD', expectedRevision: 4, actionId: 'p2', actorRole: 'doctor',
        command: { type: 'correct', factId: 'implant-size', value: '3 × 28 mm',
          source: { kind: 'staff_turn', id: 't2', exactText: 'Correction: We placed a 3 by 28 mm stent.' }, actorRole: 'doctor' } });
      expect(corrected.encounter.revision).toBe(5);
      expect(service.get('SYN-IPD')?.attachments[0].reviewedValue).toBe('3 × 28 mm');
    } finally { service.close(); }
  });
});
