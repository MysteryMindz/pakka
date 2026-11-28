import { describe, expect, it } from 'vitest';
import { canOpenClaim, createEncounter } from '../../src/domain/model';

describe('encounter boundary', () => {
  it('starts a new encounter without confirmed facts', () => {
    expect(createEncounter('SYN-001', 'inpatient')).toEqual({
      id: 'SYN-001',
      kind: 'inpatient',
      revision: 0,
      facts: []
    });
  });

  it('does not open a PM-JAY claim directly from an outpatient visit', () => {
    expect(canOpenClaim(createEncounter('SYN-OPD', 'opd'))).toBe(false);
  });

  it('allows an inpatient episode to enter local claim preparation', () => {
    expect(canOpenClaim(createEncounter('SYN-IPD', 'inpatient'))).toBe(true);
  });
});
