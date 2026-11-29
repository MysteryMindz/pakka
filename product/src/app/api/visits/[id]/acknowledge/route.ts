import { guard } from '@/server/auth';
import { acknowledgeResponse } from '@/server/exports-http';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const check = guard(request, { roles: ['doctor'], action: 'claim.acknowledge', visitId: id, write: true });
  if ('response' in check) return check.response;
  return acknowledgeResponse(demoService(), id, request);
}
