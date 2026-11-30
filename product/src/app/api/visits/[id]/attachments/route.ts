import { guard } from '@/server/auth';
import { uploadAttachmentResponse } from '@/server/attachments-http';
import { demoService } from '@/server/demo';
import { automateClaimWorkflow } from '@/server/workflow-automation';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const { id } = await context.params;
  const check = guard(request, { roles: ['desk'], action: 'attachment.upload', visitId: id, write: true });
  if ('response' in check) return check.response;
  const service = demoService();
  const response = await uploadAttachmentResponse(service, id, request);
  if (response.ok) { const snapshot = service.get(id); if (snapshot) automateClaimWorkflow(snapshot, check.user); }
  return response;
}
