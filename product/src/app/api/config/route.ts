import { publicConfig } from '@/server/config';

export const runtime = 'nodejs';
// Read keys at request time, never at build time.
export const dynamic = 'force-dynamic';

export function GET(): Response {
  return Response.json(publicConfig(), { headers: { 'Cache-Control': 'no-store' } });
}
