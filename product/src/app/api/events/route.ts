import { eventsResponse } from '@/server/live-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Live updates (docs/api-contract-live.md): which topics changed, never their data. */
export function GET(request: Request): Response {
  return eventsResponse(request);
}
