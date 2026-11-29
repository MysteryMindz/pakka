import { DEFAULT_LANGUAGE } from '@/domain/language-packs';
import { isLanguageCode } from '@/domain/languages';
import { guard } from '@/server/auth';
import { demoService } from '@/server/demo';

export const runtime = 'nodejs';

const headers = { 'Cache-Control': 'no-store' };

/** P3: the care plan as each screen needs it (docs/api-contract-phase2.md). */
export async function GET(request: Request, context: { params: Promise<{ id: string }> }): Promise<Response> {
  const { id } = await context.params;
  const url = new URL(request.url);
  const lang = url.searchParams.get('lang') ?? DEFAULT_LANGUAGE;
  const view = url.searchParams.get('view') ?? 'doctor';
  if (!isLanguageCode(lang)) return Response.json({ error: 'Unsupported language' }, { status: 422, headers });
  if (view !== 'doctor' && view !== 'patient') return Response.json({ error: 'view must be doctor or patient' }, { status: 422, headers });
  // The doctor view (proposed items, blockers) is staff-only. The patient view is opened by the
  // patient's own visit link once patient sessions (A6) land; until then it stays reachable.
  if (view === 'doctor') {
    const check = guard(request, { roles: ['doctor', 'nurse', 'admin'], action: 'care_plan.read', visitId: id });
    if ('response' in check) return check.response;
  }
  try {
    return Response.json(demoService().carePlan(id, lang, view), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Care plan unavailable';
    return Response.json({ error: message }, { status: message === 'Visit not found' ? 404 : 422, headers });
  }
}
