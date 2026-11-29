import { updateUserResponse } from '@/server/admin-http';

export const runtime = 'nodejs';

export async function PATCH(request: Request, context: { params: Promise<{ userId: string }> }): Promise<Response> {
  const { userId } = await context.params;
  return updateUserResponse(request, userId);
}
