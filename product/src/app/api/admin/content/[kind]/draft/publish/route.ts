import { publishResponse } from '@/server/content-http';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ kind: string }> }): Promise<Response> {
  return publishResponse(request, (await context.params).kind);
}
