import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { VisitService } from '../../src/server/visit-service';

const dirs: string[] = [];
const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');

afterEach(() => {
  for (const dir of dirs.splice(0)) rmSync(dir, { recursive: true, force: true });
});

describe('attachment field-review migration', () => {
  it('backfills the legacy stent-label review and keeps the old fields readable', () => {
    const dir = mkdtempSync(join(tmpdir(), 'pakka-review-migration-'));
    dirs.push(dir);
    const path = join(dir, 'visits.db');
    let service = new VisitService(path);
    service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' });
    service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'upload', actorRole: 'mitra',
      id: 'stent-label', name: 'label.png', mime: 'image/png', bytes: png });
    service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'review', actorRole: 'mitra',
      id: 'stent-label', reviewedValue: '3 × 18 mm', reviewer: 'Desk Reviewer' });
    service.close();

    // Simulate a database written before per-field reviews existed.
    const database = new DatabaseSync(path);
    database.prepare('UPDATE attachments SET review_fields = NULL').run();
    database.close();

    service = new VisitService(path);
    try {
      const stored = service.get('SYN-IPD')?.attachments[0];
      expect(stored).toMatchObject({
        reviewedValue: '3 × 18 mm',
        reviewedBy: 'Desk Reviewer',
        reviewFields: { 'implant-size': { value: '3 × 18 mm', reviewedBy: 'Desk Reviewer' } },
      });
    } finally {
      service.close();
    }
  });
});
