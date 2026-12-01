import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { aadhaarValid, consentQuestion, consentStatusAt, maskAbha, normalizeAbha } from '../../src/domain/abha';
import { externalRecords, newDemoAbha } from '../../src/server/abdm-sim';
import { HealthIdStore } from '../../src/server/health-id-store';

describe('ABHA rules (simulated)', () => {
  it('checks Aadhaar with the Verhoeff digit and never needs to keep it', () => {
    expect(aadhaarValid('2341 2341 2346')).toBe(true);
    expect(aadhaarValid('2341 2341 2345')).toBe(false); // wrong check digit
    expect(aadhaarValid('1341 2341 2346')).toBe(false); // cannot start with 1
    expect(aadhaarValid('2341 2341')).toBe(false);
  });
  it('reads and masks ABHA numbers', () => {
    expect(normalizeAbha('91 1234 5678 9012')).toBe('91-1234-5678-9012');
    expect(normalizeAbha('9112345678901')).toBeNull();
    expect(maskAbha('91-1234-5678-9012')).toBe('XX-XXXX-XXXX-9012');
    expect(newDemoAbha('Meena Iyer').address).toMatch(/^meenaiyer\d{4}@sbx$/);
  });
  it('ends consent on time, and asks in the patient’s language', () => {
    const now = new Date('2026-12-01T10:00:00Z');
    expect(consentStatusAt({ status: 'granted', requestedAt: '2026-12-01T08:00:00Z', expiresAt: '2026-12-01T09:00:00Z' }, now)).toBe('expired');
    expect(consentStatusAt({ status: 'requested', requestedAt: '2026-11-29T08:00:00Z', expiresAt: null }, now)).toBe('expired');
    expect(consentQuestion('hi', 'Dr Meera', 24, ['visits'])).toMatch(/^Dr Meera आपके दूसरे अस्पतालों के रिकॉर्ड \(पिछली मुलाक़ातें\) 24 घंटे/);
  });
  it('gives the same fictional history for the same ABHA, only of the kinds allowed', () => {
    const a = externalRecords('91-1111-2222-3333', ['prescriptions', 'allergies']);
    expect(externalRecords('91-1111-2222-3333', ['prescriptions', 'allergies'])).toEqual(a);
    expect(a.every(record => record.type === 'prescriptions' || record.type === 'allergies')).toBe(true);
    expect(a.every(record => /fictional/.test(record.source))).toBe(true);
  });
});

describe('consent requests', () => {
  let path: string; let store: HealthIdStore;
  beforeEach(() => { path = join(tmpdir(), `pakka-abha-${randomUUID()}.db`); store = new HealthIdStore(path); });
  afterEach(() => { store.close(); rmSync(path, { force: true }); });
  const doctor = { id: 'u_doc', name: 'Dr Meera', role: 'doctor' };

  it('grants for the hours chosen, only to the person who asked, and can be withdrawn', () => {
    store.setLink({ encounterId: 'SYN-IPD-001', abha: '91-1234-5678-9012', address: null, method: 'existing', by: 'Desk' });
    const asked = store.request({ encounterId: 'SYN-IPD-001', abha: '91-1234-5678-9012', requester: doctor, purpose: 'Treatment', types: ['visits'], hours: 1 });
    expect(store.request({ encounterId: 'SYN-IPD-001', abha: '91-1234-5678-9012', requester: doctor, purpose: 'again', types: ['visits'], hours: 1 }).id).toBe(asked.id);
    expect(store.activeGrant('SYN-IPD-001', doctor.id)).toBeNull();
    const now = new Date();
    const granted = store.decide(asked.id, { decision: 'granted', via: 'patient_voice', words: 'haan, dikhao', assistedBy: null }, now);
    expect(granted).toMatchObject({ status: 'granted', words: 'haan, dikhao' });
    expect(store.activeGrant('SYN-IPD-001', doctor.id)?.id).toBe(asked.id);
    expect(store.activeGrant('SYN-IPD-001', 'someone_else')).toBeNull();
    expect(store.activeGrant('SYN-IPD-001', doctor.id, new Date(now.getTime() + 2 * 3600_000))).toBeNull(); // ended after 1 hour
    expect(() => store.decide(asked.id, { decision: 'denied', via: 'patient_tap', words: null, assistedBy: null })).toThrow(/already answered/);
    store.revoke(asked.id);
    expect(store.activeGrant('SYN-IPD-001', doctor.id)).toBeNull();
  });

  it('ends open requests when a different ABHA is linked, and follows the patient across visits', () => {
    store.setLink({ encounterId: 'SYN-IPD-001', abha: '91-1234-5678-9012', address: null, method: 'existing', by: 'Desk' });
    store.setLink({ encounterId: 'SYN-IPD-002', abha: '91-1234-5678-9012', address: null, method: 'existing', by: 'Desk' });
    expect(store.otherVisits('91-1234-5678-9012', 'SYN-IPD-001')).toEqual(['SYN-IPD-002']);
    const asked = store.request({ encounterId: 'SYN-IPD-001', abha: '91-1234-5678-9012', requester: doctor, purpose: 'Treatment', types: ['visits'], hours: 24 });
    store.setLink({ encounterId: 'SYN-IPD-001', abha: '91-9999-8888-7777', address: null, method: 'existing', by: 'Desk' });
    expect(store.consent(asked.id)?.status).toBe('revoked');
  });
});
