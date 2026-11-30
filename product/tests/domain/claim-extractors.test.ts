import { describe, expect, it } from 'vitest';
import { canonicalClaimValue, extractClaimValue } from '../../src/domain/claim-extractors';

const value = (id: Parameters<typeof extractClaimValue>[0], text: string) => extractClaimValue(id, text)?.value ?? null;

describe('operated eye', () => {
  it('takes only an outright left or right eye', () => {
    expect(value('eye_side_v1', 'Surgery was on the right eye.')).toBe('Right eye');
    expect(extractClaimValue('eye_side_v1', 'Pre-op check done. Left eye operated today.')).toEqual({ value: 'Left eye', source: 'Left eye operated today.' });
  });
  it('proposes nothing when the words are unsure, negated, mixed or contradictory', () => {
    expect(value('eye_side_v1', 'Probably the right eye.')).toBeNull();
    expect(value('eye_side_v1', 'Not the left eye.')).toBeNull();
    expect(value('eye_side_v1', 'The right eye after the left eye was checked.')).toBeNull();
    expect(value('eye_side_v1', 'Right eye surgery. Left eye lens placed.')).toBeNull();
    expect(value('eye_side_v1', 'The eye was operated.')).toBeNull();
  });
  it('reads a reviewed value only in its own form', () => {
    expect(canonicalClaimValue('eye_side_v1', 'right')).toBe('Right eye');
    expect(canonicalClaimValue('eye_side_v1', 'Left Eye')).toBe('Left eye');
    expect(canonicalClaimValue('eye_side_v1', 'OD')).toBeNull();
  });
});

describe('intraocular lens power', () => {
  it('needs a lens mention and an explicit dioptre unit', () => {
    expect(value('iol_power_v1', 'We implanted a 21.5 dioptre lens.')).toBe('21.5 D');
    expect(value('iol_power_v1', 'IOL +22D placed.')).toBe('22.0 D');
    expect(value('iol_power_v1', 'We implanted a 21.5 lens.')).toBeNull();
    expect(value('iol_power_v1', 'Power was 21.5 D.')).toBeNull();
  });
  it('rejects impossible or uncertain powers', () => {
    expect(value('iol_power_v1', 'We implanted a 21.3 D lens.')).toBeNull();
    expect(value('iol_power_v1', 'We implanted around a 21.5 D lens.')).toBeNull();
    expect(value('iol_power_v1', 'Lens of 21.5 D, then a 22 D lens.')).toBeNull();
    expect(canonicalClaimValue('iol_power_v1', '45 D')).toBeNull();
    expect(canonicalClaimValue('iol_power_v1', '21.5 dioptres')).toBe('21.5 D');
  });
});

describe('delivery mode', () => {
  it('reads vaginal or caesarean only when said outright', () => {
    expect(value('delivery_mode_v1', 'Delivered by caesarean section.')).toBe('Caesarean');
    expect(value('delivery_mode_v1', 'LSCS delivery done.')).toBe('Caesarean');
    expect(value('delivery_mode_v1', 'Normal vaginal delivery.')).toBe('Vaginal');
    expect(value('delivery_mode_v1', 'Delivery went well.')).toBeNull();
    expect(value('delivery_mode_v1', 'Planned vaginal delivery, then caesarean section.')).toBeNull();
    expect(value('delivery_mode_v1', 'Not a caesarean delivery.')).toBeNull();
  });
});

describe('birth weight', () => {
  it('needs the unit and converts kilograms to whole grams exactly', () => {
    expect(value('birth_weight_v1', 'The baby weighed 2.8 kg.')).toBe('2800 g');
    expect(value('birth_weight_v1', 'Birth weight 3150 grams.')).toBe('3150 g');
    expect(value('birth_weight_v1', 'The baby weighed 2.8.')).toBeNull();
    expect(value('birth_weight_v1', 'The baby weighed about 3 kg.')).toBeNull();
    expect(value('birth_weight_v1', 'The baby weighed 28 kg.')).toBeNull();
    expect(canonicalClaimValue('birth_weight_v1', '2.80 kg')).toBe('2800 g');
    expect(canonicalClaimValue('birth_weight_v1', '2800')).toBeNull();
  });
});
