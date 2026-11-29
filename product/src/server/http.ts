import type { ActorRole, FactCommand } from '../domain/commands';
import type { SourceRef } from '../domain/model';
import { isNamedError } from './errors';
import type { CommandEnvelope, RevisionConflict, VisitService } from './visit-service';

function isObject(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function isShortString(value: unknown, max = 4000): value is string {
  return typeof value === 'string' && value.trim().length > 0 && value.length <= max;
}

function isRole(value: unknown): value is ActorRole {
  return value === 'patient' || value === 'doctor' || value === 'mitra';
}

function parseSource(value: unknown): SourceRef {
  if (!isObject(value) || !['patient_turn', 'staff_turn', 'document_review', 'staff_entry'].includes(String(value.kind)) || !isShortString(value.id, 100)) {
    throw new Error('Invalid source');
  }
  if ((value.kind === 'patient_turn' || value.kind === 'staff_turn') && !isShortString(value.exactText)) {
    throw new Error('Spoken source words are required');
  }
  if (value.exactText !== undefined && typeof value.exactText !== 'string') throw new Error('Invalid source text');
  return { kind: value.kind as SourceRef['kind'], id: value.id, exactText: value.exactText as string | undefined };
}

function parseCommand(value: unknown, role: ActorRole): FactCommand {
  if (!isObject(value) || !isShortString(value.factId, 100) || value.actorRole !== role) throw new Error('Invalid fact command');
  if (value.type === 'confirm') return { type: 'confirm', factId: value.factId, actorRole: role };
  if (value.type === 'withdraw') return { type: 'withdraw', factId: value.factId, actorRole: role };
  if (value.type === 'propose') {
    if (!isShortString(value.kind, 100) || !isShortString(value.value)) throw new Error('Invalid fact proposal');
    return { type: 'propose', factId: value.factId, kind: value.kind, value: value.value, source: parseSource(value.source), actorRole: role };
  }
  if (value.type === 'correct') {
    if (!isShortString(value.value)) throw new Error('Invalid fact correction');
    return { type: 'correct', factId: value.factId, value: value.value, source: parseSource(value.source), actorRole: role };
  }
  throw new Error('Unknown fact command');
}

function parseEnvelope(value: unknown): CommandEnvelope {
  if (!isObject(value) || !isShortString(value.encounterId, 100) || !Number.isSafeInteger(value.expectedRevision) || Number(value.expectedRevision) < 0 || !isShortString(value.actionId, 100) || !isRole(value.actorRole)) {
    throw new Error('Invalid command envelope');
  }
  return {
    encounterId: value.encounterId,
    expectedRevision: value.expectedRevision as number,
    actionId: value.actionId,
    actorRole: value.actorRole,
    command: parseCommand(value.command, value.actorRole)
  };
}

export function getVisitResponse(service: VisitService, id: string): Response {
  const snapshot = service.get(id);
  if (!snapshot) return Response.json({ error: 'Visit not found' }, { status: 404 });
  return Response.json(snapshot, { headers: { 'Cache-Control': 'no-store' } });
}

export async function commandResponse(service: VisitService, id: string, request: Request): Promise<Response> {
  let envelope: CommandEnvelope;
  try {
    const text = await request.text();
    if (text.length > 16000) throw new Error('Command too large');
    envelope = parseEnvelope(JSON.parse(text) as unknown);
    if (envelope.encounterId !== id) throw new Error('Visit ID does not match URL');
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid command' }, { status: 422 });
  }

  try {
    return Response.json(service.execute(envelope), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isNamedError<RevisionConflict>(error, 'RevisionConflict')) {
      return Response.json({ error: 'Visit changed; refresh and review', currentRevision: error.currentRevision }, { status: 409 });
    }
    if (error instanceof Error && error.message === 'Visit not found') {
      return Response.json({ error: error.message }, { status: 404 });
    }
    return Response.json({ error: error instanceof Error ? error.message : 'Command failed' }, { status: 422 });
  }
}

export async function playbackResponse(service: VisitService, id: string, request: Request): Promise<Response> {
  let revision: number;
  let actionId: string;
  try {
    const text = await request.text();
    if (text.length > 1000) throw new Error('Playback request too large');
    const body: unknown = JSON.parse(text);
    if (!isObject(body) || !Number.isSafeInteger(body.expectedRevision) || Number(body.expectedRevision) < 0 || !isShortString(body.actionId, 100) || body.actorRole !== 'doctor') {
      throw new Error('Doctor review is required to publish playback');
    }
    revision = body.expectedRevision as number;
    actionId = body.actionId;
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid playback request' }, { status: 422 });
  }
  try {
    return Response.json(service.publishOutput(id, 'patient_playback', revision, actionId, 'doctor'), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    if (isNamedError<RevisionConflict>(error, 'RevisionConflict')) return Response.json({ error: 'Visit changed; refresh and review', currentRevision: error.currentRevision }, { status: 409 });
    if (error instanceof Error && error.message === 'Visit not found') return Response.json({ error: 'Visit not found' }, { status: 404 });
    return Response.json({ error: error instanceof Error ? error.message : 'Playback not published' }, { status: 422 });
  }
}
