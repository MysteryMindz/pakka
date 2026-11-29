import { guard } from '@/server/auth';
import { playbackResponse } from '@/server/http';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const check = guard(request, { roles: ['doctor'], action: 'care_plan.publish', visitId: id, write: true });
  if ('response' in check) return check.response;
  return playbackResponse(demoService(), id, request);
}
