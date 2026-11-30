import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join, resolve, sep } from 'node:path';
import { PDFDocument } from 'pdf-lib';
import { afterEach, describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { buildClaimPackLines } from '../../src/server/exports';
import { demoAngioplastyRule } from '../../src/domain/claims';
import { VisitService } from '../../src/server/visit-service';

const dirs: string[] = [];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');
function databasePath() { const dir = mkdtempSync(join(tmpdir(), 'pakka-export-test-')); dirs.push(dir); return join(dir, 'visits.db'); }
afterEach(() => { for (const dir of dirs.splice(0)) { const target = resolve(dir); if (!target.startsWith(resolve(tmpdir()) + sep) || !basename(target).startsWith('pakka-export-test-')) throw new Error('Unsafe test cleanup'); rmSync(target, { recursive: true, force: true }); } });

function setup() {
  const service = new VisitService(databasePath());
  service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' });
  return service;
}
function prepare(service: VisitService, labelSize = '3 × 18 mm') {
  service.execute({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'p1', actorRole: 'doctor',
    command: { type: 'propose', factId: 'implant-size', kind: 'implant_detail', value: '3 × 18 mm',
      source: { kind: 'staff_turn', id: 'turn-1', exactText: 'We placed a 3 by 18 mm stent.' }, actorRole: 'doctor' } });
  service.execute({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'c1', actorRole: 'doctor',
    command: { type: 'confirm', factId: 'implant-size', actorRole: 'doctor' } });
  service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: 2, actionId: 'u1', actorRole: 'mitra',
    id: 'stent-label', name: 'demo-sticker.png', mime: 'image/png', bytes: png });
  service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 3, actionId: 'r1', actorRole: 'mitra',
    id: 'stent-label', reviewedValue: labelSize, reviewer: 'Demo Mitra' });
}

describe('versioned synthetic claim pack', () => {
  it('blocks acknowledgment until the doctor fact and real reviewed label agree', () => {
    const service = setup();
    try {
      expect(() => service.acknowledgePreparedRecord({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'early', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-123' })).toThrow(/ready/i);
      prepare(service, '3 × 28 mm');
      expect(() => service.acknowledgePreparedRecord({ encounterId: 'SYN-IPD', expectedRevision: 4, actionId: 'conflict', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-123' })).toThrow(/ready/i);
      expect(() => service.exportPreparedPack('SYN-IPD')).toThrow(/acknowledg/i);
    } finally { service.close(); }
  });

  it('exports one reviewed version and blocks a new export after correction or document removal', async () => {
    const service = setup();
    try {
      prepare(service);
      const signed = service.acknowledgePreparedRecord({ encounterId: 'SYN-IPD', expectedRevision: 4, actionId: 'ack-1', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-123' });
      expect(signed.encounter.revision).toBe(5);
      expect(service.get('SYN-IPD')?.outputs.claim_pack.status).toBe('current');
      const first = await service.exportPreparedPack('SYN-IPD');
      expect(Buffer.from(first.bytes).subarray(0, 5).toString()).toBe('%PDF-');
      expect((await PDFDocument.load(first.bytes)).getSubject()).toContain('revision 5');
      expect(buildClaimPackLines(service.get('SYN-IPD')!, demoAngioplastyRule)).toContain('Clinician acknowledgment: Demo Doctor / DEMO-123 (synthetic, identity unverified)');
      expect(buildClaimPackLines(service.get('SYN-IPD')!, demoAngioplastyRule)).toContain('Automated checks, clinician-acknowledged (synthetic demo only)');
      expect(buildClaimPackLines(service.get('SYN-IPD')!, demoAngioplastyRule).join(' ')).not.toContain('AI-assisted');

      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 5, actionId: 'p2', actorRole: 'doctor',
        command: { type: 'correct', factId: 'implant-size', value: '3 × 28 mm',
          source: { kind: 'staff_turn', id: 'turn-2', exactText: 'Correction: We placed a 3 by 28 mm stent.' }, actorRole: 'doctor' } });
      expect(service.get('SYN-IPD')?.outputs.claim_pack.status).toBe('stale');
      expect(() => service.exportPreparedPack('SYN-IPD')).toThrow(/acknowledg/i);
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 6, actionId: 'c2', actorRole: 'doctor',
        command: { type: 'confirm', factId: 'implant-size', actorRole: 'doctor' } });
      service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 7, actionId: 'r2', actorRole: 'mitra',
        id: 'stent-label', reviewedValue: '3 × 28 mm', reviewer: 'Demo Mitra' });
      service.acknowledgePreparedRecord({ encounterId: 'SYN-IPD', expectedRevision: 8, actionId: 'ack-2', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-123' });
      const second = await service.exportPreparedPack('SYN-IPD');
      expect((await PDFDocument.load(second.bytes)).getSubject()).toContain('revision 9');
      expect(first.bytes).not.toEqual(second.bytes);

      service.removeAttachment({ encounterId: 'SYN-IPD', expectedRevision: 9, actionId: 'remove', actorRole: 'mitra', id: 'stent-label' });
      expect(() => service.exportPreparedPack('SYN-IPD')).toThrow(/acknowledg/i);
      expect(Buffer.from(first.bytes).subarray(0, 5).toString()).toBe('%PDF-');
    } finally { service.close(); }
  });

  it('rejects anonymous or empty demo acknowledgment details', () => {
    const service = setup();
    try {
      prepare(service);
      expect(() => service.acknowledgePreparedRecord({ encounterId: 'SYN-IPD', expectedRevision: 4, actionId: 'bad', actorRole: 'mitra', typedName: 'Demo Doctor', registration: 'DEMO-123' })).toThrow(/doctor/i);
      expect(() => service.acknowledgePreparedRecord({ encounterId: 'SYN-IPD', expectedRevision: 4, actionId: 'empty', actorRole: 'doctor', typedName: '', registration: 'DEMO-123' })).toThrow(/name/i);
    } finally { service.close(); }
  });

  it('refuses a lossy PDF when source words use a script not supported by the demo font', async () => {
    const service = setup();
    try {
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'p', actorRole: 'doctor',
        command: { type: 'propose', factId: 'implant-size', kind: 'implant_detail', value: '3 × 18 mm',
          source: { kind: 'staff_turn', id: 't', exactText: 'तीन बाय अठारह mm stent लगाया' }, actorRole: 'doctor' } });
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'c', actorRole: 'doctor', command: { type: 'confirm', factId: 'implant-size', actorRole: 'doctor' } });
      service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: 2, actionId: 'u', actorRole: 'mitra', id: 'stent-label', name: 'label.png', mime: 'image/png', bytes: png });
      service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 3, actionId: 'r', actorRole: 'mitra', id: 'stent-label', reviewedValue: '3 × 18 mm', reviewer: 'Demo Mitra' });
      service.acknowledgePreparedRecord({ encounterId: 'SYN-IPD', expectedRevision: 4, actionId: 'a', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-123' });
      await expect(service.exportPreparedPack('SYN-IPD')).rejects.toThrow(/font|script/i);
    } finally { service.close(); }
  });
});
