import { resetPasswordResponse } from '@/server/admin-http';

export const runtime = 'nodejs';

export async function POST(request: Request, context: { params: Promise<{ userId: string }> }): Promise<Response> {
  const { userId } = await context.params;
  return resetPasswordResponse(request, userId);
}
