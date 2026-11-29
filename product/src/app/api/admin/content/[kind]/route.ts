import { kindResponse } from '@/server/content-http';

export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: Promise<{ kind: string }> }): Promise<Response> {
  const { kind } = await context.params;
  return kindResponse(request, kind);
}
