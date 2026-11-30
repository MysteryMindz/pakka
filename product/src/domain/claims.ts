import type { Encounter } from './model';
import { canOpenClaim } from './model';
import { currentFact } from './commands';
import { canonicalClaimValue, canonicalImplantSize } from './claim-extractors';
import { parseClaimRule, type ClaimDocumentRule, type ClaimRule } from './claim-rules';
import rawAngioplastyRule from '../../seed/rules/angioplasty-demo.json';

export interface AttachmentFieldReview {
  value: string;
  reviewedBy: string;
  reviewedAt: string;
}

export interface AttachmentMeta {
  id: string;
  name: string;
  mime: string;
  sha256: string;
  bytes: number;
  uploadedRevision: number;
  reviewedValue: string | null;
  reviewedBy: string | null;
  reviewedAt: string | null;
  /** Per-field reviews for data-driven documents. Legacy records use the three fields above until migrated. */
  reviewFields?: Record<string, AttachmentFieldReview>;
}
export type ClaimItemStatus = 'missing' | 'proposed' | 'conflict' | 'present_unreviewed' | 'ready';
export interface ClaimItem { id: string; label: string; status: ClaimItemStatus; detail: string; }
export interface AngioplastyClaimRule extends ClaimRule {
  /** Compatibility aliases retained until the generic screens land in PR 2. */
  implantFactId: string;
  documentId: string;
  question: string;
}

const parsedAngioplastyRule = parseClaimRule(rawAngioplastyRule);
const angioplastyFact = parsedAngioplastyRule.clinicalFacts[0];
const angioplastyDocument = parsedAngioplastyRule.documents[0];
export const demoAngioplastyRule: AngioplastyClaimRule = {
  ...parsedAngioplastyRule,
  implantFactId: angioplastyFact.id,
  documentId: angioplastyDocument.id,
  question: angioplastyFact.question,
};

export { canonicalImplantSize };
export type { ClaimRule } from './claim-rules';

function fieldReview(attachment: AttachmentMeta, document: ClaimDocumentRule, fieldId: string): AttachmentFieldReview | null {
  const current = attachment.reviewFields?.[fieldId];
  if (current?.value && current.reviewedBy && current.reviewedAt) return current;

  // The existing angioplasty record stored one reviewed value directly on the attachment.
  // Read it as the document's only review field so current synthetic cases continue to work.
  if (document.reviewFields.length === 1 && document.reviewFields[0].id === fieldId &&
      attachment.reviewedValue && attachment.reviewedBy && attachment.reviewedAt) {
    return { value: attachment.reviewedValue, reviewedBy: attachment.reviewedBy, reviewedAt: attachment.reviewedAt };
  }
  return null;
}

const capitalized = (value: string) => value.charAt(0).toUpperCase() + value.slice(1);

export function evaluateClaim(encounter: Encounter, attachments: AttachmentMeta[], rule: ClaimRule): { items: ClaimItem[]; ready: boolean } {
  const factValues = new Map<string, { value: string | null; status: ClaimItemStatus }>();
  const clinicalItems: ClaimItem[] = rule.clinicalFacts.map(definition => {
    const fact = currentFact(encounter, definition.id);
    const value = fact?.kind === definition.kind ? canonicalClaimValue(definition.validator, fact.value) : null;
    const status: ClaimItemStatus = !fact || !value || fact.status === 'withdrawn'
      ? 'missing'
      : fact.status === 'confirmed' ? 'ready' : 'proposed';
    factValues.set(definition.id, { value, status });
    return { id: definition.id, label: definition.label, status, detail: value ? `From doctor: ${value}` : definition.question };
  });

  const documentItems: ClaimItem[] = rule.documents.map(document => {
    const attachment = attachments.find(item => item.id === document.id);
    if (!attachment) return { id: document.id, label: document.label, status: 'missing', detail: document.missingText };

    const reviewedFields = document.reviewFields.map(field => {
      const review = fieldReview(attachment, document, field.id);
      return { definition: field, value: review ? canonicalClaimValue(field.validator, review.value) : null };
    });
    if (reviewedFields.some(field => !field.value)) {
      return { id: document.id, label: document.label, status: 'present_unreviewed', detail: document.reviewText };
    }

    const conflict = reviewedFields.find(field => {
      if (!field.definition.compareToFactId) return false;
      const clinical = factValues.get(field.definition.compareToFactId);
      return clinical?.status === 'ready' && clinical.value !== field.value;
    });
    if (conflict?.definition.compareToFactId) {
      const clinical = factValues.get(conflict.definition.compareToFactId);
      return { id: document.id, label: document.label, status: 'conflict',
        detail: `${capitalized(document.name)} says ${conflict.value}; doctor says ${clinical?.value}. Ask the doctor to review the source.` };
    }

    const reviewed = reviewedFields.map(field => `${field.definition.label}: ${field.value}`).join('; ');
    return { id: document.id, label: document.label, status: 'ready', detail: `Reviewed. ${reviewed}` };
  });

  const items = [...clinicalItems, ...documentItems];
  const syntheticInpatient = encounter.id.startsWith('SYN-') && canOpenClaim(encounter);
  return { items, ready: syntheticInpatient && items.every(item => item.status === 'ready') };
}
