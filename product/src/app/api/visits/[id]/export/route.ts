import { guard } from '@/server/auth';
import { exportResponse } from '@/server/exports-http';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const check = guard(request, { roles: ['desk', 'admin'], action: 'claim.export', visitId: id });
  if ('response' in check) return check.response;
  return exportResponse(demoService(), id);
}
