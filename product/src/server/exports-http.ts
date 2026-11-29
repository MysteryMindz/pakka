import { isNamedError } from './errors';
import type { RevisionConflict, VisitService } from './visit-service';

function errorResponse(error: unknown): Response {
  if (isNamedError<RevisionConflict>(error, 'RevisionConflict')) return Response.json({ error: 'Visit changed; refresh and review', currentRevision: error.currentRevision }, { status: 409 });
  if (error instanceof Error && /not found/i.test(error.message)) return Response.json({ error: error.message }, { status: 404 });
  if (error instanceof Error && /acknowledgment required/i.test(error.message)) return Response.json({ error: error.message }, { status: 409 });
  return Response.json({ error: error instanceof Error ? error.message : 'Claim pack action failed' }, { status: 422 });
}

export async function acknowledgeResponse(service: VisitService, id: string, request: Request): Promise<Response> {
  try {
    const text = await request.text();
    if (text.length > 2000) throw new Error('Acknowledgment request too large');
    const body: unknown = JSON.parse(text);
    if (!body || typeof body !== 'object') throw new Error('Invalid acknowledgment');
    const data = body as Record<string, unknown>;
    if (!Number.isSafeInteger(data.expectedRevision) || Number(data.expectedRevision) < 0 ||
        typeof data.actionId !== 'string' || !data.actionId.trim() || data.actionId.length > 100 ||
        typeof data.typedName !== 'string' || typeof data.registration !== 'string' ||
        data.actorRole !== 'doctor') throw new Error('Doctor acknowledgment details required');
    const result = service.acknowledgePreparedRecord({ encounterId: id, expectedRevision: data.expectedRevision as number,
      actionId: data.actionId, actorRole: 'doctor', typedName: data.typedName, registration: data.registration });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return errorResponse(error); }
}

export async function exportResponse(service: VisitService, id: string): Promise<Response> {
  try {
    const result = await service.exportPreparedPack(id);
    return new Response(new Uint8Array(result.bytes), { headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${result.fileName}"`,
      'Cache-Control': 'no-store',
      'X-Content-Type-Options': 'nosniff'
    } });
  } catch (error) { return errorResponse(error); }
}
