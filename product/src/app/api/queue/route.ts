import { authEnforced } from '@/server/config';
import { authStore, tokenFrom } from '@/server/auth';
import { registrationService } from '@/server/registration-demo';

export const runtime = 'nodejs';

/**
 * Public for the waiting-hall board (token numbers only). Visit ids are included only for signed-in
 * staff, who need them to open a patient's visit.
 */
export function GET(request: Request): Response {
  try {
    const departmentCode = new URL(request.url).searchParams.get('department') ?? 'GM';
    const queue = registrationService().queue(departmentCode);
    const session = authStore().session(tokenFrom(request));
    const staff = !authEnforced() || ('user' in session && session.user.role !== 'patient');
    if (staff) return Response.json(queue, { headers: { 'Cache-Control': 'no-store' } });
    const strip = (items: typeof queue.waiting) => items.map(({ token, room, status }) => ({ token, room, status }));
    return Response.json({ ...queue, waiting: strip(queue.waiting), called: strip(queue.called) }, { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) { return Response.json({ error: error instanceof Error ? error.message : 'Invalid queue' }, { status: 422 }); }
}
