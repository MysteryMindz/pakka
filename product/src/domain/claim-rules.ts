import { isClaimValueAdapterId, type ClaimValueAdapterId } from './claim-extractors';

export interface ClaimClinicalFactRule {
  id: string;
  kind: string;
  label: string;
  question: string;
  extractor: ClaimValueAdapterId;
  validator: ClaimValueAdapterId;
}
export interface ClaimDocumentReviewFieldRule {
  id: string;
  label: string;
  validator: ClaimValueAdapterId;
  compareToFactId: string | null;
}
export interface ClaimDocumentRule {
  id: string;
  label: string;
  acceptedMimeTypes: string[];
  missingText: string;
  reviewText: string;
  reviewFields: ClaimDocumentReviewFieldRule[];
}
export interface ClaimRule {
  schemaVersion: 1;
  id: string;
  version: string;
  label: string;
  illustrative: true;
  source: string;
  claimTargetDays: number;
  claimTargetSource: string;
  clinicalFacts: ClaimClinicalFactRule[];
  documents: ClaimDocumentRule[];
}

const object = (value: unknown, label: string): Record<string, unknown> => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object`);
  return value as Record<string, unknown>;
};
const text = (value: unknown, label: string, max = 500): string => {
  if (typeof value !== 'string' || !value.trim() || value.length > max) throw new Error(`${label} must be non-empty text up to ${max} characters`);
  return value.trim();
};
const id = (value: unknown, label: string): string => {
  const result = text(value, label, 100);
  if (!/^[a-z0-9][a-z0-9-]*$/.test(result)) throw new Error(`${label} must use lower-case letters, digits and dashes`);
  return result;
};
const factKind = (value: unknown, label: string): string => {
  const result = text(value, label, 100);
  if (!/^[a-z][a-z0-9_]*$/.test(result)) throw new Error(`${label} must use lower-case letters, digits and underscores`);
  return result;
};
const adapter = (value: unknown, label: string): ClaimValueAdapterId => {
  if (!isClaimValueAdapterId(value)) throw new Error(`${label} names an unknown reviewed extractor`);
  return value;
};
const unique = (values: string[], label: string) => {
  if (new Set(values).size !== values.length) throw new Error(`${label} IDs must be unique`);
};

/** Validates rule data before a checklist can use it. Current claim rules must be explicitly illustrative. */
export function parseClaimRule(value: unknown): ClaimRule {
  const raw = object(value, 'claim rule');
  if (raw.schemaVersion !== 1) throw new Error('claim rule schemaVersion must be 1');
  if (raw.illustrative !== true) throw new Error('claim rule must be marked illustrative');
  const source = text(raw.source, 'claim rule source');
  if (!/not an official/i.test(source)) throw new Error('claim rule source must say it is not an official rule');
  if (!Number.isSafeInteger(raw.claimTargetDays) || Number(raw.claimTargetDays) < 1 || Number(raw.claimTargetDays) > 365) throw new Error('claimTargetDays must be an integer from 1 to 365');

  if (!Array.isArray(raw.clinicalFacts) || raw.clinicalFacts.length === 0) throw new Error('claim rule needs at least one clinical fact');
  const clinicalFacts = raw.clinicalFacts.map((entry, index): ClaimClinicalFactRule => {
    const fact = object(entry, `clinicalFacts[${index}]`);
    return { id: id(fact.id, `clinicalFacts[${index}].id`), kind: factKind(fact.kind, `clinicalFacts[${index}].kind`),
      label: text(fact.label, `clinicalFacts[${index}].label`), question: text(fact.question, `clinicalFacts[${index}].question`),
      extractor: adapter(fact.extractor, `clinicalFacts[${index}].extractor`), validator: adapter(fact.validator, `clinicalFacts[${index}].validator`) };
  });
  unique(clinicalFacts.map(fact => fact.id), 'clinical fact');
  const factIds = new Set(clinicalFacts.map(fact => fact.id));

  if (!Array.isArray(raw.documents) || raw.documents.length === 0) throw new Error('claim rule needs at least one document');
  const documents = raw.documents.map((entry, index): ClaimDocumentRule => {
    const document = object(entry, `documents[${index}]`);
    if (!Array.isArray(document.acceptedMimeTypes) || document.acceptedMimeTypes.length === 0) throw new Error(`documents[${index}] needs acceptedMimeTypes`);
    const acceptedMimeTypes = document.acceptedMimeTypes.map((item, itemIndex) => text(item, `documents[${index}].acceptedMimeTypes[${itemIndex}]`, 100));
    if (!Array.isArray(document.reviewFields) || document.reviewFields.length === 0) throw new Error(`documents[${index}] needs at least one review field`);
    const reviewFields = document.reviewFields.map((entryField, fieldIndex): ClaimDocumentReviewFieldRule => {
      const field = object(entryField, `documents[${index}].reviewFields[${fieldIndex}]`);
      const compareToFactId = field.compareToFactId === null || field.compareToFactId === undefined ? null : id(field.compareToFactId, `documents[${index}].reviewFields[${fieldIndex}].compareToFactId`);
      if (compareToFactId && !factIds.has(compareToFactId)) throw new Error(`documents[${index}] review field refers to an unknown clinical fact`);
      return { id: id(field.id, `documents[${index}].reviewFields[${fieldIndex}].id`), label: text(field.label, `documents[${index}].reviewFields[${fieldIndex}].label`),
        validator: adapter(field.validator, `documents[${index}].reviewFields[${fieldIndex}].validator`), compareToFactId };
    });
    unique(reviewFields.map(field => field.id), `documents[${index}] review field`);
    return { id: id(document.id, `documents[${index}].id`), label: text(document.label, `documents[${index}].label`), acceptedMimeTypes,
      missingText: text(document.missingText, `documents[${index}].missingText`), reviewText: text(document.reviewText, `documents[${index}].reviewText`), reviewFields };
  });
  unique(documents.map(document => document.id), 'document');
  unique([...clinicalFacts.map(fact => fact.id), ...documents.map(document => document.id)], 'checklist item');

  return { schemaVersion: 1, id: id(raw.id, 'claim rule id'), version: text(raw.version, 'claim rule version', 100), label: text(raw.label, 'claim rule label'),
    illustrative: true, source, claimTargetDays: Number(raw.claimTargetDays), claimTargetSource: text(raw.claimTargetSource, 'claimTargetSource', 1000), clinicalFacts, documents };
}
