import { describe, expect, it } from 'vitest';
import { createEncounter } from '../../src/domain/model';
import { downloadAttachmentResponse, removeAttachmentResponse, reviewAttachmentResponse, uploadAttachmentResponse } from '../../src/server/attachments-http';
import { VisitService } from '../../src/server/visit-service';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');
function setup() { const service = new VisitService(':memory:'); service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: 'angioplasty-one-stent-demo' }); return service; }
function uploadRequest(bytes = png, mime = 'image/png', name = 'synthetic-label.png', revision = 0) {
  const body = new FormData();
  body.set('expectedRevision', String(revision)); body.set('actionId', `upload-${revision}`); body.set('actorRole', 'mitra');
  body.set('file', new File([new Uint8Array(bytes)], name, { type: mime }));
  return new Request('http://localhost/api/visits/SYN-IPD/attachments', { method: 'POST', body });
}
function actionRequest(action: string, revision: number, extra: Record<string, unknown> = {}) {
  return new Request('http://localhost/api/visits/SYN-IPD/attachments/stent-label', { method: action,
    body: JSON.stringify({ expectedRevision: revision, actionId: `${action}-${revision}`, actorRole: 'mitra', ...extra }) });
}

describe('attachment HTTP path', () => {
  it('stores a real uploaded file, exposes its bytes, reviews it, and removes it', async () => {
    const service = setup();
    try {
      expect((await uploadAttachmentResponse(service, 'SYN-IPD', uploadRequest())).status).toBe(200);
      expect(service.get('SYN-IPD')?.attachments[0].reviewedValue).toBeNull();
      const download = downloadAttachmentResponse(service, 'SYN-IPD', 'stent-label');
      expect(download.status).toBe(200);
      expect(Buffer.from(await download.arrayBuffer())).toEqual(png);
      expect((await reviewAttachmentResponse(service, 'SYN-IPD', 'stent-label', actionRequest('POST', 1, { reviewedValue: '3 by 18 mm', reviewer: 'Demo Mitra' }))).status).toBe(200);
      expect(service.get('SYN-IPD')?.attachments[0].reviewedValue).toBe('3 × 18 mm');
      expect((await removeAttachmentResponse(service, 'SYN-IPD', 'stent-label', actionRequest('DELETE', 2))).status).toBe(200);
      expect(downloadAttachmentResponse(service, 'SYN-IPD', 'stent-label').status).toBe(404);
    } finally { service.close(); }
  });

  it('rejects fake content, oversized files, malformed review and stale revision', async () => {
    const service = setup();
    try {
      expect((await uploadAttachmentResponse(service, 'SYN-IPD', uploadRequest(Buffer.from('<script>bad</script>'.repeat(3))))).status).toBe(422);
      expect((await uploadAttachmentResponse(service, 'SYN-IPD', uploadRequest(Buffer.alloc(2 * 1024 * 1024 + 1)))).status).toBe(422);
      expect((await uploadAttachmentResponse(service, 'SYN-IPD', uploadRequest())).status).toBe(200);
      expect((await reviewAttachmentResponse(service, 'SYN-IPD', 'stent-label', actionRequest('POST', 1, { reviewedValue: 'unknown', reviewer: 'Demo Mitra' }))).status).toBe(422);
      expect((await removeAttachmentResponse(service, 'SYN-IPD', 'stent-label', actionRequest('DELETE', 0))).status).toBe(409);
    } finally { service.close(); }
  });
});
