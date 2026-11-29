import { hangUpResponse } from '@/server/phone-http';

export const runtime = 'nodejs';

/** P3: the caller hangs up. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return hangUpResponse(request, (await context.params).id);
}
