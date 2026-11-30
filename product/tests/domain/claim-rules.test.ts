import { describe, expect, it } from 'vitest';
import { canonicalClaimValue, extractClaimValue } from '../../src/domain/claim-extractors';
import { evaluateClaim, type AttachmentMeta, demoAngioplastyRule } from '../../src/domain/claims';
import { parseClaimRule } from '../../src/domain/claim-rules';
import type { Encounter } from '../../src/domain/model';

const ruleData = {
  schemaVersion: 1,
  id: 'multi-item-demo',
  version: 'synthetic-1',
  label: 'Multiple item test package',
  illustrative: true,
  source: 'Illustrative test checklist, not an official PM-JAY rule',
  claimTargetDays: 7,
  claimTargetSource: 'Illustrative test reminder, not an official timeline.',
  clinicalFacts: [
    { id: 'first-size', kind: 'implant_detail', label: 'First size', question: 'What was the first size?', extractor: 'implant_size_v1', validator: 'implant_size_v1' },
    { id: 'second-size', kind: 'implant_detail', label: 'Second size', question: 'What was the second size?', extractor: 'implant_size_v1', validator: 'implant_size_v1' },
  ],
  documents: [
    { id: 'first-label', label: 'First label', acceptedMimeTypes: ['image/png'], missingText: 'Upload first label.', reviewText: 'Review first label.',
      reviewFields: [{ id: 'size', label: 'First label', validator: 'implant_size_v1', compareToFactId: 'first-size' }] },
    { id: 'second-label', label: 'Second label', acceptedMimeTypes: ['image/png'], missingText: 'Upload second label.', reviewText: 'Review second label.',
      reviewFields: [{ id: 'size', label: 'Second label', validator: 'implant_size_v1', compareToFactId: 'second-size' }] },
  ],
} as const;

const encounter = (id = 'SYN-MULTI'): Encounter => ({
  id,
  kind: 'inpatient',
  revision: 4,
  facts: [
    { id: 'first-size', kind: 'implant_detail', value: '3 × 18 mm', status: 'confirmed', revision: 2, source: { kind: 'staff_turn', id: 'one', exactText: 'A 3 by 18 mm stent.' } },
    { id: 'second-size', kind: 'implant_detail', value: '4 × 20 mm', status: 'confirmed', revision: 4, source: { kind: 'staff_turn', id: 'two', exactText: 'A 4 by 20 mm stent.' } },
  ],
});

const attachment = (id: string, fieldValue: string): AttachmentMeta => ({
  id,
  name: `${id}.png`,
  mime: 'image/png',
  sha256: 'a'.repeat(64),
  bytes: 100,
  uploadedRevision: 4,
  reviewedValue: null,
  reviewedBy: null,
  reviewedAt: null,
  reviewFields: { size: { value: fieldValue, reviewedBy: 'desk-user', reviewedAt: '2026-11-30T10:00:00Z' } },
});

describe('data-driven illustrative claim rules', () => {
  it('loads angioplasty through the validated list format while retaining PR 1 compatibility aliases', () => {
    expect(demoAngioplastyRule).toMatchObject({
      schemaVersion: 1,
      illustrative: true,
      implantFactId: 'implant-size',
      documentId: 'stent-label',
      clinicalFacts: [{ kind: 'implant_detail', extractor: 'implant_size_v1' }],
      documents: [{ reviewFields: [{ compareToFactId: 'implant-size' }] }],
    });
    expect(demoAngioplastyRule.source).toMatch(/not an official/i);
  });

  it('uses only a named extractor and requires explicit dimensions and units', () => {
    expect(extractClaimValue('implant_size_v1', 'We placed a 3 by 18 mm stent.')).toMatchObject({ value: '3 × 18 mm' });
    expect(extractClaimValue('implant_size_v1', 'Maybe we placed a 3 by 18 mm stent.')).toBeNull();
    expect(extractClaimValue('implant_size_v1', 'We placed a 3 by 18 stent.')).toBeNull();
    expect(canonicalClaimValue('implant_size_v1', '3 by 18')).toBeNull();
  });

  it('rejects non-illustrative, executable-looking, duplicate and dangling rule data', () => {
    expect(() => parseClaimRule({ ...ruleData, illustrative: false })).toThrow(/illustrative/i);
    expect(() => parseClaimRule({ ...ruleData, clinicalFacts: [{ ...ruleData.clinicalFacts[0], extractor: '() => value' }] })).toThrow(/unknown reviewed extractor/i);
    expect(() => parseClaimRule({ ...ruleData, documents: [ruleData.documents[0], { ...ruleData.documents[0] }] })).toThrow(/unique/i);
    expect(() => parseClaimRule({ ...ruleData, documents: [{ ...ruleData.documents[0], reviewFields: [{ ...ruleData.documents[0].reviewFields[0], compareToFactId: 'unknown-fact' }] }] })).toThrow(/unknown clinical fact/i);
  });

  it('evaluates every configured clinical fact and document, including explicit conflicts', () => {
    const rule = parseClaimRule(ruleData);
    const attachments = [attachment('first-label', '3 × 18 mm'), attachment('second-label', '4 × 20 mm')];
    const ready = evaluateClaim(encounter(), attachments, rule);
    expect(ready.items.map(item => [item.id, item.status])).toEqual([
      ['first-size', 'ready'], ['second-size', 'ready'], ['first-label', 'ready'], ['second-label', 'ready'],
    ]);
    expect(ready.ready).toBe(true);

    const conflict = evaluateClaim(encounter(), [attachments[0], attachment('second-label', '4 × 22 mm')], rule);
    expect(conflict.items.find(item => item.id === 'second-label')?.status).toBe('conflict');
    expect(conflict.ready).toBe(false);
  });

  it('never marks a non-synthetic encounter ready even when every item is complete', () => {
    const rule = parseClaimRule(ruleData);
    expect(evaluateClaim(encounter('IPD-REAL-1'), [attachment('first-label', '3 × 18 mm'), attachment('second-label', '4 × 20 mm')], rule).ready).toBe(false);
  });
});
