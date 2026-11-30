import { answersResponse } from '@/server/scheme-help-http';

export const runtime = 'nodejs';

/** S4: the patient's three answers. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return answersResponse(request, (await context.params).id);
}
