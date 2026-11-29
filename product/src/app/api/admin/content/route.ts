import { overviewResponse } from '@/server/content-http';

export const runtime = 'nodejs';

export function GET(request: Request): Response {
  return overviewResponse(request);
}
