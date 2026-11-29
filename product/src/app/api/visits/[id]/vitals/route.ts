import { readResponse, saveResponse } from '@/server/vitals-http';

export const runtime = 'nodejs';

type Context = { params: Promise<{ id: string }> };

/** V4: latest readings and every record (docs/api-contract-vitals.md). */
export async function GET(request: Request, context: Context): Promise<Response> {
  return readResponse(request, (await context.params).id);
}

/** V3: save readings the nurse has checked. */
export async function POST(request: Request, context: Context): Promise<Response> {
  return saveResponse(request, (await context.params).id);
}
