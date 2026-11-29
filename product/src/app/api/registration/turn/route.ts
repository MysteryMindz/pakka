import { ConsentRequired } from '@/domain/consent';
import { authStore, clientKey, tokenFrom } from '@/server/auth';
import { dataMode } from '@/server/config';
import { registrationTurns } from '@/server/providers';
import { SessionConflict, SessionNotFound } from '@/server/registration-service';
import { parseTurnInput, RegistrationRateLimited } from '@/server/registration-turns';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store' };

/** Public (kiosk or own phone). The opening turn must carry the patient's consent (A7). */
export async function POST(request: Request): Promise<Response> {
  let input;
  try {
    const text = await request.text();
    if (text.length > 4000) throw new Error('Turn request is too large');
    input = parseTurnInput(JSON.parse(text));
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Invalid turn request' }, { status: 422, headers });
  }
  // Staff-assisted registration records the signed-in desk or nurse on the consent record.
  const session = authStore().session(tokenFrom(request));
  const recordedBy = 'user' in session && ['desk', 'nurse', 'admin'].includes(session.user.role)
    ? { id: session.user.id, name: session.user.name, role: session.user.role } : null;
  try {
    return Response.json(await registrationTurns().turn(input, { dataMode: dataMode(), client: clientKey(request), recordedBy }), { headers });
  } catch (error) {
    if (error instanceof ConsentRequired) return Response.json({ error: error.message, reason: 'consent_required' }, { status: 422, headers });
    if (error instanceof RegistrationRateLimited) {
      return Response.json({ error: error.message, retryAfterSeconds: error.retryAfterSeconds },
        { status: 429, headers: { ...headers, 'Retry-After': String(error.retryAfterSeconds) } });
    }
    if (error instanceof SessionNotFound) return Response.json({ error: error.message }, { status: 404, headers });
    if (error instanceof SessionConflict) return Response.json({ error: error.message }, { status: 409, headers });
    return Response.json({ error: error instanceof Error ? error.message : 'Turn failed' }, { status: 422, headers });
  }
}
