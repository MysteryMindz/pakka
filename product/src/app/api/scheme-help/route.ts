import { deskListResponse } from '@/server/scheme-help-http';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** S6: the desk's list of visits with scheme answers. */
export function GET(request: Request): Response {
  return deskListResponse(request);
}
