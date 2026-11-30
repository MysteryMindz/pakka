import { createHash } from 'node:crypto';
import { currentFact } from '../domain/commands';
import type { ClaimRule } from '../domain/claim-rules';
import type { Encounter } from '../domain/model';
import type { AttachmentMeta } from '../domain/claims';

export const RECORD_DIGEST_VERSION = 1;

/**
 * Everything a doctor's claim sign-off covers, in a fixed order: the case, the package and its version, every required
 * fact (value, status, the doctor's exact source words) and every required document (file hash, type, each reviewed
 * field and who reviewed it). The record revision is left out on purpose: the sign-off itself advances it.
 */
export function claimRecordContent(encounter: Encounter, attachments: AttachmentMeta[], rule: ClaimRule) {
  return {
    digestVersion: RECORD_DIGEST_VERSION,
    encounterId: encounter.id,
    package: { id: rule.id, version: rule.version },
    facts: rule.clinicalFacts.map(definition => {
      const fact = currentFact(encounter, definition.id);
      return { id: definition.id, kind: fact?.kind ?? null, value: fact?.value ?? null, status: fact?.status ?? null,
        factRevision: fact?.revision ?? null, sourceWords: fact?.source.exactText ?? null };
    }),
    documents: rule.documents.map(definition => {
      const file = attachments.find(item => item.id === definition.id);
      return {
        id: definition.id, sha256: file?.sha256 ?? null, mime: file?.mime ?? null, bytes: file?.bytes ?? null,
        reviews: definition.reviewFields.map(field => {
          const review = file?.reviewFields?.[field.id]
            ?? (definition.reviewFields.length === 1 && file?.reviewedValue ? { value: file.reviewedValue, reviewedBy: file.reviewedBy, reviewedAt: file.reviewedAt } : null);
          return { field: field.id, value: review?.value ?? null, reviewedBy: review?.reviewedBy ?? null, reviewedAt: review?.reviewedAt ?? null };
        }),
      };
    }),
  };
}

/** SHA-256 of the content above. Any change to a fact, a file, a review or the package gives a different digest. */
export function claimRecordDigest(encounter: Encounter, attachments: AttachmentMeta[], rule: ClaimRule): string {
  return createHash('sha256').update(JSON.stringify(claimRecordContent(encounter, attachments, rule))).digest('hex');
}
