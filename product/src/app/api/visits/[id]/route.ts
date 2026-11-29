import { demoService } from '@/server/demo';
import { getVisitResponse } from '@/server/http';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  if (!demoService().get(id)) return Response.json({ error: 'Visit not found' }, { status: 404 });
  return getVisitResponse(demoService(), id);
}
