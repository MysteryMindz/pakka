import { formHelp, isFormQuestion } from '@/domain/form-help';
import { randomUUID } from 'node:crypto';
import { guard } from '@/server/auth';
import { aiProvider } from '@/server/providers';
import { FORM_WRITERS, formFor, jsonBody, noStore } from '@/server/forms-http';
import { registrationService } from '@/server/registration-demo';
import { consentFrom, extractAnswers, withAiProposals } from '@/domain/form-extract';
import { findDangerPhrase } from '@/domain/language';
import { packFor } from '@/domain/language-packs';
import { isLanguageCode } from '@/domain/languages';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Context = { params: Promise<{ id: string; formId: string }> };

/**
 * One spoken (or typed) answer: `{ sectionId, fieldId?, candidate?, language, exactText }`, or `{ consent: true, … }`.
 * Returns proposals only; nothing is saved until the patient says the answers are right. A danger phrase stops the
 * form, shows the emergency message and raises a safety alert for the nurses.
 */
export async function POST(request: Request, context: Context): Promise<Response> {
  const { id, formId } = await context.params;
  const check = guard(request, { roles: FORM_WRITERS, action: 'form.turn', visitId: id, write: true });
  if ('response' in check) return check.response;
  const found = formFor(id, formId);
  if ('response' in found) return found.response;
  const body = await jsonBody(request);
  const exactText = typeof body?.exactText === 'string' ? body.exactText.trim() : '';
  if (!body || !isLanguageCode(body.language) || !exactText || exactText.length > 600) {
    return Response.json({ error: 'Send the words (up to 600 characters) and their language.' }, { status: 422, headers: noStore });
  }
  const language = body.language;

  if (findDangerPhrase(exactText)) {
    let alertId: string | null = null;
    try {
      const actionId = typeof body.actionId === 'string' && body.actionId.length <= 80 ? body.actionId : randomUUID();
      alertId = registrationService().createSafetyAlert({ exactText, actionId, encounterId: id }).id;
    } catch (error) {
      console.error('[pakka] form safety alert failed:', error instanceof Error ? error.message : 'unknown error');
    }
    return Response.json({ proposals: [], warning: { message: packFor(language).emergencyMessage, alertId }, extractor: 'rules' }, { headers: noStore });
  }

  if (body.consent === true) {
    // Rules only: an AI never decides consent.
    return Response.json({ consent: consentFrom(exactText, language), extractor: 'rules' }, { headers: noStore });
  }

  const section = found.template.sections.find(item => item.id === body.sectionId);
  if (!section) return Response.json({ error: 'Unknown section.' }, { status: 422, headers: noStore });
  const fieldId = typeof body.fieldId === 'string' && section.fields.some(field => field.id === body.fieldId) ? body.fieldId : null;
  // A question about the form ("next of kin ka matlab kya hai?") gets an explanation, and nothing is filled from it.
  if (isFormQuestion(exactText)) {
    return Response.json({ proposals: [], help: formHelp(exactText, language, section.fields, fieldId), warning: null, extractor: 'rules' }, { headers: noStore });
  }
  const candidate = fieldId && typeof body.candidate === 'string' && body.candidate.length <= 80 ? body.candidate : null;
  const target = { fieldId, candidate };
  const rules = extractAnswers(section, exactText, language, target);

  const fields = section.fields.filter(field => !fieldId || field.id === fieldId);
  const provider = aiProvider();
  const ai = provider?.proposeFormFields
    ? await provider.proposeFormFields({ exactText, language, fields: fields.map(field => ({ id: field.id, kind: field.kind, label: field.label.en })) }).catch(() => null)
    : null;
  const proposals = withAiProposals(section, rules, ai, exactText, language, target);
  const usedAi = proposals.some(item => !rules.some(rule => rule.fieldId === item.fieldId && rule.status === item.status && rule.value === item.value));
  return Response.json({ proposals, warning: null, extractor: usedAi && provider ? provider.name : 'rules' }, { headers: noStore });
}
