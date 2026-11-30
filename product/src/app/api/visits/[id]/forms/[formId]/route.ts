import { authStore, guard, VISIT_READERS } from '@/server/auth';
import { aiProvider } from '@/server/providers';
import { formView, markReviewed, recordConsent, saveSection, witnessConsent } from '@/server/form-service';
import { FORM_WRITERS, formErrorResponse, formFor, jsonBody, noStore } from '@/server/forms-http';
import { isLanguageCode } from '@/domain/languages';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string; formId: string }> };

/** The form for this visit: the patient's saved answers, consent, status and version history. */
export async function GET(request: Request, context: Context): Promise<Response> {
  const { id, formId } = await context.params;
  const check = guard(request, { roles: VISIT_READERS, action: 'form.read', visitId: id });
  if ('response' in check) return check.response;
  const found = formFor(id, formId);
  if ('response' in found) return found.response;
  return Response.json(formView(found.template, id), { headers: noStore });
}

/**
 * `{ action, expectedRevision, … }`:
 * - `save_section` `{ sectionId, answers }`: the patient said this section is right.
 * - `reviewed`: the patient heard the read-back and said all of it is correct.
 * - `consent` `{ words, language, consenter, representative?, interpreter?, witnessed? }`: spoken consent, exact words.
 * - `witness`: a nurse, doctor or desk staff member confirms they heard the consent.
 * Every answer is checked against the words it came from; nothing here confirms a clinical fact.
 */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id, formId } = await context.params;
  const body = await jsonBody(request);
  const action = typeof body?.action === 'string' ? body.action : 'unknown';
  const check = guard(request, { roles: FORM_WRITERS, action: `form.${action}`, visitId: id, write: true });
  if ('response' in check) return check.response;
  const found = formFor(id, formId);
  if ('response' in found) return found.response;
  if (!body) return Response.json({ error: 'Send a JSON form action.' }, { status: 422, headers: noStore });
  const expected = Number.isInteger(body.expectedRevision) && (body.expectedRevision as number) >= 0 ? body.expectedRevision as number : null;
  if (expected === null) return Response.json({ error: 'Send the revision you were looking at.' }, { status: 422, headers: noStore });
  const { template } = found;
  try {
    if (action === 'save_section') saveSection(template, id, check.user, body.sectionId, body.answers, expected);
    else if (action === 'reviewed') markReviewed(template, id, check.user, expected);
    else if (action === 'consent') {
      const words = typeof body.words === 'string' ? body.words.trim() : '';
      // A labelled machine translation for staff, when an AI provider is configured; never used to decide consent.
      const translation = words && isLanguageCode(body.language) && body.language !== 'en'
        ? await aiProvider()?.translate({ text: words, from: body.language, to: 'en' }).catch(() => null) ?? null : null;
      recordConsent(template, id, check.user, { words: body.words, language: body.language, consenter: body.consenter,
        representative: body.representative, interpreter: body.interpreter, witnessed: body.witnessed }, translation, expected);
    } else if (action === 'witness') witnessConsent(template, id, check.user, expected);
    else return Response.json({ error: 'Unknown form action.' }, { status: 422, headers: noStore });
  } catch (error) {
    return formErrorResponse(error);
  }
  authStore().audit({ user: check.user, visitId: id, action: `form.${action}`, result: 'allowed', detail: `form:${formId}` });
  return Response.json(formView(template, id), { headers: noStore });
}
