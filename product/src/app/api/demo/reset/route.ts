import { guard } from '@/server/auth';
import { dataMode } from '@/server/config';
import { DEMO_ID, isDemoCase, resetDemoCase } from '@/server/demo';

export const runtime = 'nodejs';

/** Resets one synthetic demo case (default SYN-IPD-001) to its starting state. Admin only, never outside synthetic mode. */
export async function POST(request: Request): Promise<Response> {
  if (dataMode() !== 'synthetic') return Response.json({ error: 'Reset is only available with synthetic data.' }, { status: 404 });
  let id = DEMO_ID;
  const text = await request.text();
  if (text.trim()) {
    try { const body = JSON.parse(text) as { id?: unknown }; if (typeof body.id === 'string') id = body.id; }
    catch { return Response.json({ error: 'Send JSON such as { "id": "SYN-IPD-001" }.' }, { status: 422 }); }
  }
  if (!isDemoCase(id)) return Response.json({ error: 'Only demo cases may be reset.' }, { status: 404 });
  const check = guard(request, { roles: ['admin'], action: 'demo.reset_case', visitId: id, write: true });
  if ('response' in check) return check.response;
  try {
    return Response.json(resetDemoCase(id), { headers: { 'Cache-Control': 'no-store' } });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'Reset failed' }, { status: 422 });
  }
}
