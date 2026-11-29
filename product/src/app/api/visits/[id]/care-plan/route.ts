import { DEFAULT_LANGUAGE } from '@/domain/language-packs';
import { isLanguageCode } from '@/domain/languages';
import { guard, VISIT_READERS } from '@/server/auth';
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
  // The doctor view (proposed items, blockers) is staff-only; the patient view is for staff or the
  // patient whose visit this is.
  const check = view === 'doctor'
    ? guard(request, { roles: ['doctor', 'nurse', 'admin'], action: 'care_plan.read', visitId: id })
    : guard(request, { roles: VISIT_READERS, action: 'care_plan.read_patient', visitId: id });
  if ('response' in check) return check.response;
  try {
    return Response.json(demoService().carePlan(id, lang, view), { headers });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'Care plan unavailable';
    return Response.json({ error: message }, { status: message === 'Visit not found' ? 404 : 422, headers });
  }
}
