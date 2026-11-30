import { describe, expect, it } from 'vitest';
import { extractImplantSize } from '../../src/domain/implant-extract';

describe('synthetic implant phrase extraction', () => {
  it('proposes a size only when the speaker states one explicitly', () => {
    expect(extractImplantSize('We placed a 3 by 18 mm stent.')).toEqual({
      value: '3 × 18 mm',
      source: 'We placed a 3 by 18 mm stent.'
    });
  });

  it('leaves negated or uncertain sizes empty', () => {
    expect(extractImplantSize('No 3 by 18 mm stent was used.')).toBeNull();
    expect(extractImplantSize('Maybe it was a 3 by 18 mm stent.')).toBeNull();
    expect(extractImplantSize('I am not sure of the size.')).toBeNull();
  });

  it('keeps a decimal size whole instead of cutting it at the decimal point', () => {
    expect(extractImplantSize('We placed a 3.5 by 18 mm stent.')).toEqual({ value: '3.5 × 18 mm', source: 'We placed a 3.5 by 18 mm stent.' });
    expect(extractImplantSize('Check done. We placed a 2.75 by 12 mm stent.')?.value).toBe('2.75 × 12 mm');
  });
});
