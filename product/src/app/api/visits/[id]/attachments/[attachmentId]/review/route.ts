import { guard } from '@/server/auth';
import { reviewAttachmentResponse } from '@/server/attachments-http';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string; attachmentId: string }> }) {
  const { id, attachmentId } = await context.params;
  const check = guard(request, { roles: ['desk'], action: 'attachment.review', visitId: id, write: true });
  if ('response' in check) return check.response;
  return reviewAttachmentResponse(demoService(), id, attachmentId, request);
}
