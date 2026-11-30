import { isNamedError } from './errors';
import { ruleForCase, type RevisionConflict, type VisitService } from './visit-service';

function failure(error: unknown): Response {
  if (isNamedError<RevisionConflict>(error, 'RevisionConflict')) return Response.json({ error: 'Visit changed; refresh and review', currentRevision: error.currentRevision }, { status: 409 });
  if (error instanceof Error && /^(Visit|Attachment) not found$/.test(error.message)) return Response.json({ error: error.message }, { status: 404 });
  return Response.json({ error: error instanceof Error ? error.message : 'Attachment action failed' }, { status: 422 });
}

function parseRevision(value: unknown): number {
  const revision = typeof value === 'string' ? Number(value) : value;
  if (!Number.isSafeInteger(revision) || Number(revision) < 0) throw new Error('Valid expected revision required');
  return revision as number;
}

function shortString(value: unknown, label: string, max = 100): string {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label} required`);
  return value;
}

/** The named document, or the package's only document when an older client does not name one. Never a guess between several. */
function documentIdFor(service: VisitService, encounterId: string, given: unknown): string {
  if (typeof given === 'string' && given.trim()) return shortString(given, 'Document', 100);
  const documents = ruleForCase(service.get(encounterId))?.documents ?? [];
  if (documents.length === 1) return documents[0].id;
  throw new Error('Name the document being attached');
}

export async function uploadAttachmentResponse(service: VisitService, id: string, request: Request): Promise<Response> {
  try {
    const length = Number(request.headers.get('content-length') || 0);
    if (length > 2 * 1024 * 1024 + 100_000) throw new Error('Document exceeds upload limit');
    const form = await request.formData();
    const file = form.get('file');
    if (!(file instanceof File) || file.size > 2 * 1024 * 1024) throw new Error('A document up to 2 MB is required');
    const result = service.uploadAttachment({
      encounterId: id, expectedRevision: parseRevision(form.get('expectedRevision')), actionId: shortString(form.get('actionId'), 'Action ID'),
      actorRole: shortString(form.get('actorRole'), 'Mitra role') as 'mitra', id: documentIdFor(service, id, form.get('documentId')),
      name: file.name, mime: file.type, bytes: new Uint8Array(await file.arrayBuffer())
    });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

function parseAction(text: string) {
  if (text.length > 1000) throw new Error('Attachment action too large');
  const data: unknown = JSON.parse(text);
  if (!data || typeof data !== 'object') throw new Error('Invalid attachment action');
  const body = data as Record<string, unknown>;
  return {
    expectedRevision: parseRevision(body.expectedRevision), actionId: shortString(body.actionId, 'Action ID'),
    actorRole: shortString(body.actorRole, 'Mitra role') as 'mitra',
    reviewedValue: body.reviewedValue, values: body.values, reviewer: body.reviewer
  };
}

export async function reviewAttachmentResponse(service: VisitService, id: string, attachmentId: string, request: Request): Promise<Response> {
  try {
    const body = parseAction(await request.text());
    const values = body.values && typeof body.values === 'object' && !Array.isArray(body.values)
      ? Object.fromEntries(Object.entries(body.values as Record<string, unknown>).map(([key, value]) => [key, shortString(value, 'Reviewed value', 120)]))
      : undefined;
    const result = service.reviewAttachment({ encounterId: id, id: attachmentId, expectedRevision: body.expectedRevision, actionId: body.actionId,
      actorRole: body.actorRole, values, reviewedValue: values ? undefined : shortString(body.reviewedValue, 'Reviewed value', 120),
      reviewer: shortString(body.reviewer, 'Reviewer', 80) });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export async function removeAttachmentResponse(service: VisitService, id: string, attachmentId: string, request: Request): Promise<Response> {
  try {
    const body = parseAction(await request.text());
    const result = service.removeAttachment({ encounterId: id, id: attachmentId, expectedRevision: body.expectedRevision, actionId: body.actionId, actorRole: body.actorRole });
    return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return failure(error); }
}

export function downloadAttachmentResponse(service: VisitService, id: string, attachmentId: string): Response {
  const documents = ruleForCase(service.get(id))?.documents ?? [];
  if (!/^SYN-[A-Za-z0-9-]+$/.test(id) || !documents.some(document => document.id === attachmentId)) return Response.json({ error: 'Attachment not found' }, { status: 404 });
  const file = service.getAttachment(id, attachmentId);
  if (!file) return Response.json({ error: 'Attachment not found' }, { status: 404 });
  return new Response(new Uint8Array(file.bytes), { headers: {
    'Content-Type': file.meta.mime,
    'Content-Disposition': `inline; filename="synthetic-${attachmentId}"`,
    'Cache-Control': 'no-store',
    'X-Content-Type-Options': 'nosniff'
  } });
}
