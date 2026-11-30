import { schemeHelpResponse } from '@/server/scheme-help-http';

export const runtime = 'nodejs';

/** S3: scheme help for a visit (docs/api-contract-schemes.md). */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return schemeHelpResponse(request, (await context.params).id);
}
