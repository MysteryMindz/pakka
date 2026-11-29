import { stepDoneResponse } from '@/server/guide-http';

export const runtime = 'nodejs';

/** G3: mark one guide step done. */
export async function POST(request: Request, context: { params: Promise<{ id: string; stepId: string }> }): Promise<Response> {
  const { id, stepId } = await context.params;
  return stepDoneResponse(request, id, stepId);
}
