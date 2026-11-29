import { versionResponse } from '@/server/content-http';

export const runtime = 'nodejs';

export async function GET(request: Request, context: { params: Promise<{ kind: string; version: string }> }): Promise<Response> {
  const { kind, version } = await context.params;
  return versionResponse(request, kind, version);
}
