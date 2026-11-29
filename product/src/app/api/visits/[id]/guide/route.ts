import { guideResponse } from '@/server/guide-http';

export const runtime = 'nodejs';

/** G2: today's next steps from the published care plan (docs/api-contract-guide.md). */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return guideResponse(request, (await context.params).id);
}
