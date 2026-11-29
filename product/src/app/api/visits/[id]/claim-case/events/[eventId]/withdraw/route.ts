import { withdrawStepResponse } from '@/server/claim-case-http';

export const runtime = 'nodejs';

/** K3: withdraw a wrongly entered step, with a reason. */
export async function POST(request: Request, context: { params: Promise<{ id: string; eventId: string }> }): Promise<Response> {
  const { id, eventId } = await context.params;
  return withdrawStepResponse(request, id, eventId);
}
