import { reviewAttachmentResponse } from '@/server/attachments-http';
import { demoService } from '@/server/demo';

export async function POST(request: Request, context: { params: Promise<{ id: string; attachmentId: string }> }) {
  const { id, attachmentId } = await context.params;
  return reviewAttachmentResponse(demoService(), id, attachmentId, request);
}
