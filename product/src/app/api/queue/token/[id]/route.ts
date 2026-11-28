import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  if (!id.startsWith('SYN-OPD-')) return Response.json({ error: 'Token not found' }, { status: 404 });
  const status = registrationService().tokenStatus(id);
  return status ? Response.json(status, { headers: { 'Cache-Control': 'no-store' } })
    : Response.json({ error: 'Token not found' }, { status: 404 });
}
