import { registrationTurns } from '@/server/providers';
import { SessionConflict, SessionNotFound } from '@/server/registration-service';
import { parseTurnInput } from '@/server/registration-turns';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store' };

export async function POST(request: Request): Promise<Response> {
  let input;
  try {
    const text = await request.text();
    if (text.length > 4000) throw new Error('Turn request is too large');
    input = parseTurnInput(JSON.parse(text));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid turn request' }, { status: 422, headers });
  }
  try {
    return Response.json(await registrationTurns().turn(input), { headers });
  } catch (error) {
    if (error instanceof SessionNotFound) return Response.json({ error: error.message }, { status: 404, headers });
    if (error instanceof SessionConflict) return Response.json({ error: error.message }, { status: 409, headers });
    return Response.json({ error: error instanceof Error ? error.message : 'Turn failed' }, { status: 422, headers });
  }
}
