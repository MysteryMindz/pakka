import { parseResponse } from '@/server/vitals-http';

export const runtime = 'nodejs';

/** V2: split the nurse's words into readings; writes nothing. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return parseResponse(request, (await context.params).id);
}
