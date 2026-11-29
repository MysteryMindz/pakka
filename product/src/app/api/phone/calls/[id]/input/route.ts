import { callInputResponse } from '@/server/phone-http';

export const runtime = 'nodejs';

/** P2: one keypad entry or one spoken answer. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return callInputResponse(request, (await context.params).id);
}
