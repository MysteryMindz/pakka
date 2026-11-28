import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

export function GET(request: Request): Response {
  try {
    const departmentCode = new URL(request.url).searchParams.get('department') ?? 'GM';
    return Response.json(registrationService().queue(departmentCode), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Invalid queue' }, { status: 422 }); }
}
