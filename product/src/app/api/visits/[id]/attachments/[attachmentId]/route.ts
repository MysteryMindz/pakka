import { downloadAttachmentResponse, removeAttachmentResponse } from '@/server/attachments-http';
import { demoService } from '@/server/demo';

type Context = { params: Promise<{ id: string; attachmentId: string }> };
export async function GET(_request: Request, context: Context) {
  const { id, attachmentId } = await context.params;
  return downloadAttachmentResponse(demoService(), id, attachmentId);
}
export async function DELETE(request: Request, context: Context) {
  const { id, attachmentId } = await context.params;
  return removeAttachmentResponse(demoService(), id, attachmentId, request);
}
