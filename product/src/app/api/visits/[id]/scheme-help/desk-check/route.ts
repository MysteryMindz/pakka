import { deskCheckResponse } from '@/server/scheme-help-http';

export const runtime = 'nodejs';

/** S5: what the desk found on the official portal. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return deskCheckResponse(request, (await context.params).id);
}
