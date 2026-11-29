import { sayResponse } from '@/server/guide-http';

export const runtime = 'nodejs';

/** G4: "where now?" / "I'm done" by voice. */
export async function POST(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  return sayResponse(request, (await context.params).id);
}
