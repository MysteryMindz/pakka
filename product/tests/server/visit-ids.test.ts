import { describe, expect, it } from 'vitest';
import { isOpdVisitId, isVisitIdForMode, newOpdVisitId } from '../../src/server/visit-ids';

describe('visit ids per data mode', () => {
  it('makes SYN-OPD- ids with synthetic data and OPD- ids with real data', () => {
    expect(newOpdVisitId('synthetic')).toMatch(/^SYN-OPD-[0-9a-f-]{36}$/);
    expect(newOpdVisitId('real')).toMatch(/^OPD-[0-9a-f-]{36}$/);
  });

  it('never mixes synthetic and real records', () => {
    expect(isVisitIdForMode('SYN-OPD-1234', 'synthetic')).toBe(true);
    expect(isVisitIdForMode('SYN-IPD-001', 'synthetic')).toBe(true);
    expect(isVisitIdForMode('OPD-1234', 'synthetic')).toBe(false);
    expect(isVisitIdForMode('OPD-1234', 'real')).toBe(true);
    expect(isVisitIdForMode('IPD-55', 'real')).toBe(true);
    expect(isVisitIdForMode('SYN-OPD-1234', 'real')).toBe(false);
    expect(isVisitIdForMode('XYZ-1', 'real')).toBe(false);
    expect(isVisitIdForMode('OPD-1/../x', 'real')).toBe(false);
  });

  it('recognises an OPD visit in either mode', () => {
    expect(isOpdVisitId('SYN-OPD-1234')).toBe(true);
    expect(isOpdVisitId('OPD-1234')).toBe(true);
    expect(isOpdVisitId('SYN-IPD-001')).toBe(false);
  });
});
