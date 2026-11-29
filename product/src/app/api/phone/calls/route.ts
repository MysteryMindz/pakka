import { startCallResponse } from '@/server/phone-http';

export const runtime = 'nodejs';

/** P1: a call is answered (docs/api-contract-phone.md). */
export function POST(request: Request): Promise<Response> {
  return startCallResponse(request);
}
