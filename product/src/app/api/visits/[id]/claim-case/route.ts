import { caseResponse } from '@/server/claim-case-http';

export const runtime = 'nodejs';

/** K1: the Ayushman desk case tracker (docs/api-contract-claim-case.md). */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return caseResponse(request, (await context.params).id);
}
