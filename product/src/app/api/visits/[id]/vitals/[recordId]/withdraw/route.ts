import { withdrawResponse } from '@/server/vitals-http';

export const runtime = 'nodejs';

/** V5: withdraw a wrong record (it stays visible, crossed out). */
export async function POST(request: Request, context: { params: Promise<{ id: string; recordId: string }> }): Promise<Response> {
  const { id, recordId } = await context.params;
  return withdrawResponse(request, id, recordId);
}
