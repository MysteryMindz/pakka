import { playbackResponse } from '@/server/http';
import { demoService } from '@/server/demo';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  return playbackResponse(demoService(), id, request);
}
