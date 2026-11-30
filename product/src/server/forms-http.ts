// Shared parts of the form routes: which form, which visit, who may write, and error responses.
import { formAppliesTo, formTemplate, type FormTemplate } from '../domain/forms';
import type { AccountRole } from './auth-store';
import { demoService } from './demo';
import { isNamedError } from './errors';
import { registrationService } from './registration-demo';

export const noStore = { 'Cache-Control': 'no-store' };
/** The patient themself, or staff helping them. Admins can read but do not fill a patient's form. */
export const FORM_WRITERS: readonly AccountRole[] = ['patient', 'nurse', 'desk', 'doctor'];

function visitExists(id: string): boolean {
  if (demoService().get(id)) return true;
  try { return Boolean(registrationService().get(id)); } catch { return false; }
}

/** The template for this visit, or an error response (unknown form, wrong kind of visit, no such visit). */
export function formFor(visitId: string, formId: string): { template: FormTemplate } | { response: Response } {
  const template = formTemplate(formId);
  if (!template) return { response: Response.json({ error: 'Form not found' }, { status: 404, headers: noStore }) };
  if (!formAppliesTo(template, visitId)) return { response: Response.json({ error: 'This form is for inpatient admissions.' }, { status: 404, headers: noStore }) };
  if (!visitExists(visitId)) return { response: Response.json({ error: 'Visit not found' }, { status: 404, headers: noStore }) };
  return { template };
}

export function formErrorResponse(error: unknown): Response {
  if (isNamedError(error, 'FormConflict')) return Response.json({ error: (error as Error).message, reason: 'conflict' }, { status: 409, headers: noStore });
  if (isNamedError(error, 'FormInputError')) return Response.json({ error: (error as Error).message }, { status: 422, headers: noStore });
  console.error('[pakka] form request failed:', error instanceof Error ? error.message : 'unknown error');
  return Response.json({ error: 'The form could not be saved. Try again.' }, { status: 500, headers: noStore });
}

export async function jsonBody(request: Request): Promise<Record<string, unknown> | null> {
  try {
    const body = await request.json() as unknown;
    return body && typeof body === 'object' && !Array.isArray(body) ? body as Record<string, unknown> : null;
  } catch { return null; }
}
