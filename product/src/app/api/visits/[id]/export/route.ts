import { exportResponse } from '@/server/exports-http';
import { demoService } from '@/server/demo';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return exportResponse(demoService(), id);
}
