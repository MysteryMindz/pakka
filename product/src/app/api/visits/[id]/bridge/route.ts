import { isLanguageCode } from '@/domain/languages';
import { guard, VISIT_READERS } from '@/server/auth';
import type { BridgeError } from '@/server/bridge-service';
import { isNamedError } from '@/server/errors';
import { demoService } from '@/server/demo';
import { bridgeService } from '@/server/providers';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store' };

/** P6: the conversation. view=patient returns only what the patient may see. */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const view = new URL(request.url).searchParams.get('view') ?? 'doctor';
  if (view !== 'doctor' && view !== 'patient') return Response.json({ error: 'view must be doctor or patient' }, { status: 422, headers });
  const check = view === 'doctor'
    ? guard(request, { roles: ['doctor', 'nurse', 'admin'], action: 'bridge.read', visitId: id })
    : guard(request, { roles: VISIT_READERS, action: 'bridge.read_patient', visitId: id });
  if ('response' in check) return check.response;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404, headers });
  // A signed-in patient always gets the patient view, whatever they ask for.
  return Response.json({ turns: bridgeService().list(id, check.user.role === 'patient' ? 'patient' : view) }, { headers });
}

/** P6: one turn. Doctor turns need the doctor; patient turns the patient (or staff holding the room tablet). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  let body: Record<string, unknown>;
  try {
    const text = await request.text();
    if (text.length > 3000) throw new Error('Turn is too large');
    body = JSON.parse(text) as Record<string, unknown>;
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid turn' }, { status: 422, headers });
  }
  const speaker = body.speaker;
  if (speaker !== 'doctor' && speaker !== 'patient') return Response.json({ error: 'speaker must be doctor or patient' }, { status: 422, headers });
  const check = guard(request, { roles: speaker === 'doctor' ? ['doctor'] : ['patient', 'doctor', 'nurse'], action: `bridge.${speaker}_turn`, visitId: id, write: true });
  if ('response' in check) return check.response;
  if (!isLanguageCode(body.language)) return Response.json({ error: 'Unsupported language' }, { status: 422, headers });
  if (speaker === 'doctor' && body.language !== 'en') return Response.json({ error: 'Doctor turns are in English in Phase 2' }, { status: 422, headers });
  const visit = demoService().get(id);
  if (!visit) return Response.json({ error: 'Visit not found' }, { status: 404, headers });
  try {
    const turn = await bridgeService().addTurn({ encounterId: id, encounter: visit.encounter, speaker, language: body.language,
      exactText: typeof body.exactText === 'string' ? body.exactText : '', actionId: typeof body.actionId === 'string' ? body.actionId : '' });
    return Response.json(turn, { status: 201, headers });
  } catch (error) {
    if (isNamedError<BridgeError>(error, 'BridgeError')) return Response.json({ error: error.message }, { status: error.status, headers });
    return Response.json({ error: 'Turn could not be saved' }, { status: 422, headers });
  }
}
