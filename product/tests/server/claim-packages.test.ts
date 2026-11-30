import { describe, expect, it } from 'vitest';
import { claimPackage, claimPackages } from '../../src/domain/claim-packages';
import { claimProgress } from '../../src/domain/claim-progress';
import { createEncounter } from '../../src/domain/model';
import { VisitService } from '../../src/server/visit-service';

const png = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC0lEQVR42mP8/x8AAwMCAO+/uXcAAAAASUVORK5CYII=', 'base64');
const ANGIO = 'angioplasty-one-stent-demo';
const desk = { name: 'Mitra Priya', role: 'desk' };

function preparedAngioplasty(service: VisitService) {
  let revision = service.get('SYN-IPD')!.encounter.revision;
  const next = () => revision++;
  service.execute({ encounterId: 'SYN-IPD', expectedRevision: next(), actionId: 'p1', actorRole: 'doctor',
    command: { type: 'propose', factId: 'implant-size', kind: 'implant_detail', value: '3 × 18 mm',
      source: { kind: 'staff_turn', id: 't1', exactText: 'We placed a 3 by 18 mm stent.' }, actorRole: 'doctor' } });
  service.execute({ encounterId: 'SYN-IPD', expectedRevision: next(), actionId: 'c1', actorRole: 'doctor', command: { type: 'confirm', factId: 'implant-size', actorRole: 'doctor' } });
  service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: next(), actionId: 'u1', actorRole: 'mitra', id: 'stent-label', name: 'label.png', mime: 'image/png', bytes: png });
  service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: next(), actionId: 'r1', actorRole: 'mitra', id: 'stent-label',
    values: { 'implant-size': '3 by 18 mm' }, reviewer: 'Demo Mitra' });
  service.acknowledgePreparedRecord({ encounterId: 'SYN-IPD', expectedRevision: next(), actionId: 'a1', actorRole: 'doctor', typedName: 'Demo Doctor', registration: 'DEMO-1' });
}

describe('claim packages', () => {
  it('every package is validated, illustrative and says it is not an official rule', () => {
    expect(claimPackages.length).toBeGreaterThan(0);
    for (const rule of claimPackages) {
      expect(rule.illustrative).toBe(true);
      expect(rule.source).toMatch(/not an official/i);
      expect(claimPackage(rule.id)).toBe(rule);
    }
    expect(claimPackage('made-up')).toBeNull();
    expect(claimPackage(null)).toBeNull();
  });

  it('has no checklist and refuses documents until the desk chooses a package', () => {
    const service = new VisitService(':memory:');
    service.create(createEncounter('SYN-IPD', 'inpatient'));
    expect(service.get('SYN-IPD')!.claimPackage).toBeNull();
    expect(() => service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'u0', actorRole: 'mitra', id: 'stent-label', name: 'label.png', mime: 'image/png', bytes: png }))
      .toThrow(/Choose the claim package/);
    expect(() => service.selectClaimPackage({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 's0', ruleId: 'made-up', by: desk })).toThrow(/Unknown claim package/);
    const chosen = service.selectClaimPackage({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 's1', ruleId: ANGIO, by: desk });
    expect(chosen.encounter.revision).toBe(1);
    expect(service.get('SYN-IPD')!.claimPackage).toMatchObject({ ruleId: ANGIO, selectedBy: desk });
    expect(service.get('SYN-IPD')!.events.at(-1)?.type).toBe('claim_package.selected');
    service.close();
  });

  it('only synthetic cases get a package', () => {
    const service = new VisitService(':memory:');
    service.create(createEncounter('IPD-REAL-1', 'inpatient'));
    expect(() => service.selectClaimPackage({ encounterId: 'IPD-REAL-1', expectedRevision: 0, actionId: 's', ruleId: ANGIO, by: desk })).toThrow(/synthetic/i);
    service.close();
  });

  it('choosing the package again after sign-off marks the prepared pack out of date and blocks export', async () => {
    const service = new VisitService(':memory:');
    service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: ANGIO });
    preparedAngioplasty(service);
    expect(service.get('SYN-IPD')!.outputs.claim_pack.status).toBe('current');
    expect((await service.exportPreparedPack('SYN-IPD')).bytes.length).toBeGreaterThan(0);
    service.selectClaimPackage({ encounterId: 'SYN-IPD', expectedRevision: service.get('SYN-IPD')!.encounter.revision, actionId: 's2', ruleId: ANGIO, by: desk });
    expect(service.get('SYN-IPD')!.outputs.claim_pack.status).toBe('stale');
    expect(() => service.exportPreparedPack('SYN-IPD')).toThrow(/acknowledg/i);
    service.close();
  });

  it('reviews every field in its own format and never accepts a malformed value', () => {
    const service = new VisitService(':memory:');
    service.create(createEncounter('SYN-IPD', 'inpatient'), { claimPackageId: ANGIO });
    service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: 0, actionId: 'u1', actorRole: 'mitra', id: 'stent-label', name: 'label.png', mime: 'image/png', bytes: png });
    expect(() => service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'r0', actorRole: 'mitra', id: 'stent-label',
      values: { 'implant-size': 'about three' }, reviewer: 'Demo Mitra' })).toThrow(/exactly as printed/);
    // The older single-value form still works for a one-field document.
    service.reviewAttachment({ encounterId: 'SYN-IPD', expectedRevision: 1, actionId: 'r1', actorRole: 'mitra', id: 'stent-label', reviewedValue: '3 x 18 mm', reviewer: 'Demo Mitra' });
    expect(service.get('SYN-IPD')!.attachments[0].reviewFields?.['implant-size']?.value).toBe('3 × 18 mm');
    expect(() => service.uploadAttachment({ encounterId: 'SYN-IPD', expectedRevision: 2, actionId: 'u2', actorRole: 'mitra', id: 'other-doc', name: 'x.png', mime: 'image/png', bytes: png }))
      .toThrow(/Unsupported document/);
    service.close();
  });
});

describe('generic progress', () => {
  it('needs every fact answered and confirmed, and every document reviewed', () => {
    const rule = { clinicalFacts: [{ id: 'a' }, { id: 'b' }], documents: [{ id: 'd1' }, { id: 'd2' }] } as never;
    const items = (a: string, b: string, d1: string, d2: string) => [
      { id: 'a', label: 'A', status: a, detail: '' }, { id: 'b', label: 'B', status: b, detail: '' },
      { id: 'd1', label: 'D1', status: d1, detail: '' }, { id: 'd2', label: 'D2', status: d2, detail: '' }] as never;
    const partly = claimProgress(items('ready', 'missing', 'ready', 'missing'), rule, 'not_created');
    expect(partly.steps.find(step => step.id === 'answer')?.state).toBe('todo');
    expect(partly.steps.find(step => step.id === 'attach')?.state).toBe('todo');
    expect(partly.steps[0].label).toBe('Doctor answers the focused questions');
    const conflicted = claimProgress(items('ready', 'ready', 'ready', 'conflict'), rule, 'not_created');
    expect(conflicted.steps.find(step => step.id === 'review')?.state).toBe('attention');
    expect(conflicted.next?.actor).toBe('doctor');
  });
});
