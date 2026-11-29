import { recordStepResponse } from '@/server/claim-case-http';

export const runtime = 'nodejs';

/** K2: record a step seen on the scheme portal (or admission and discharge). */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return recordStepResponse(request, (await context.params).id);
}
