import type { Encounter } from './model';
import { canOpenClaim } from './model';
import { currentFact } from './commands';
import rule from '../../seed/rules/angioplasty-demo.json';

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
}
export type ClaimItemStatus = 'missing' | 'proposed' | 'conflict' | 'present_unreviewed' | 'ready';
export interface ClaimItem { id: string; label: string; status: ClaimItemStatus; detail: string; }
export interface ClaimRule { id: string; version: string; label: string; source: string; implantFactId: string; documentId: string; question: string;
  /** Days from discharge for the claim-preparation reminder (B12 case tracker); illustrative until official rules load. */
  claimTargetDays: number; claimTargetSource: string; }
export const demoAngioplastyRule: ClaimRule = rule;

export function canonicalImplantSize(value: string): string | null {
  const match = /^(\d(?:\.\d+)?)\s*(?:×|x|by)\s*(\d{1,2}(?:\.\d+)?)\s*mm$/i.exec(value.trim());
  return match ? `${match[1]} × ${match[2]} mm` : null;
}

export function evaluateClaim(encounter: Encounter, attachments: AttachmentMeta[], rule: ClaimRule): { items: ClaimItem[]; ready: boolean } {
  const fact = currentFact(encounter, rule.implantFactId);
  const factSize = fact?.kind === 'implant_detail' ? canonicalImplantSize(fact.value) : null;
  const fieldStatus: ClaimItemStatus = !fact || !factSize ? 'missing' : fact.status === 'confirmed' ? 'ready' : 'proposed';
  const label = attachments.find(item => item.id === rule.documentId);
  const reviewedSize = label?.reviewedValue ? canonicalImplantSize(label.reviewedValue) : null;
  const documentStatus: ClaimItemStatus = !label ? 'missing' : !reviewedSize || !label.reviewedBy || !label.reviewedAt ? 'present_unreviewed' : fieldStatus === 'ready' && reviewedSize !== factSize ? 'conflict' : 'ready';
  const items: ClaimItem[] = [
    { id: rule.implantFactId, label: 'Doctor-confirmed stent size', status: fieldStatus,
      detail: factSize ? `From doctor: ${factSize}` : rule.question },
    { id: rule.documentId, label: 'Actual stent label document', status: documentStatus,
      detail: !label ? 'Upload the real synthetic label file.' : documentStatus === 'present_unreviewed' ? 'File attached; inspect and record the size printed on it.' : documentStatus === 'conflict' ? `Label says ${reviewedSize}; doctor says ${factSize}. Ask the doctor to review the source.` : `Reviewed label: ${reviewedSize}` }
  ];
  return { items, ready: canOpenClaim(encounter) && items.every(item => item.status === 'ready') };
}
