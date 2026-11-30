import { describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { acknowledgeResponse, exportResponse } from '../../src/server/exports-http';
import { VisitService } from '../../src/server/visit-service';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');
function setup() { const service = new VisitService(':memory:'); service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' }); return service; }
function request(revision: number, actorRole = 'doctor') { return new Request('http://localhost/api/visits/SYN-IPD/acknowledge', { method: 'POST', body: JSON.stringify({ expectedRevision: revision, actionId: `ack-${revision}-${actorRole}`, actorRole, typedName: 'Demo Doctor', registration: 'DEMO-123' }) }); }

describe('claim pack HTTP boundary', () => {
  it('blocks early acknowledgment and returns a versioned downloadable PDF only after review', async () => {
    const service = setup();
    try {
      expect((await acknowledgeResponse(service, 'SYN-IPD', request(0))).status).toBe(422);
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'p', actorRole: 'doctor',
        command: { type: 'propose', factId: 'implant-size', kind: 'implant_detail', value: '3 × 18 mm', source: { kind: 'staff_turn', id: 't', exactText: 'We placed a 3 by 18 mm stent.' }, actorRole: 'doctor' } });
      service.execute({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'c', actorRole: 'doctor', command: { type: 'confirm', factId: 'implant-size', actorRole: 'doctor' } });
      service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: 2, actionId: 'u', actorRole: 'mitra', id: 'stent-label', name: 'label.png', mime: 'image/png', bytes: png });
      service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 3, actionId: 'r', actorRole: 'mitra', id: 'stent-label', reviewedValue: '3 × 18 mm', reviewer: 'Demo Mitra' });
      expect((await acknowledgeResponse(service, 'SYN-IPD', request(4, 'mitra'))).status).toBe(422);
      expect((await acknowledgeResponse(service, 'SYN-IPD', request(4))).status).toBe(200);
      const response = await exportResponse(service, 'SYN-IPD');
      expect(response.status).toBe(200);
      expect(response.headers.get('content-type')).toBe('application/pdf');
      expect(response.headers.get('content-disposition')).toContain('revision-5.pdf');
      expect(Buffer.from(await response.arrayBuffer()).subarray(0, 5).toString()).toBe('%PDF-');
      service.removeAttachment({ encounterId: 'SYN-IPD', expectedRevision: 5, actionId: 'd', actorRole: 'mitra', id: 'stent-label' });
      expect((await exportResponse(service, 'SYN-IPD')).status).toBe(409);
    } finally { service.close(); }
  });
});
