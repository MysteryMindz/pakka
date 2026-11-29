import { askResponse } from '@/server/content-http';

export const runtime = 'nodejs';

export async function POST(request: Request): Promise<Response> {
  return askResponse(request);
}
