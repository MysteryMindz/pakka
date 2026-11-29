import { guard } from '@/server/auth';
import { downloadAttachmentResponse, removeAttachmentResponse } from '@/server/attachments-http';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

type Context = { params: Promise<{ id: string; attachmentId: string }> };
export async function GET(request: Request, context: Context) {
  const { id, attachmentId } = await context.params;
  const check = guard(request, { roles: ['desk', 'doctor', 'admin'], action: 'attachment.download', visitId: id });
  if ('response' in check) return check.response;
  return downloadAttachmentResponse(demoService(), id, attachmentId);
}
export async function DELETE(request: Request, context: Context) {
  const { id, attachmentId } = await context.params;
  const check = guard(request, { roles: ['desk'], action: 'attachment.remove', visitId: id, write: true });
  if ('response' in check) return check.response;
  return removeAttachmentResponse(demoService(), id, attachmentId, request);
}
