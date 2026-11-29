import { afterEach, describe, expect, it, vi } from 'vitest';
import { randomUUID } from 'node:crypto';
import { unlinkSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';
import { canOpenClaim } from '../../src/domain/model';

const answers = {
  name: 'My name is Ramesh Nayak', age: '45', sex: 'male', mobile: '98410 23456',
  location: 'Ganjam Odisha', problem: 'Fever and body pain', duration: '3 days',
};

describe('synthetic registration transaction', () => {
  afterEach(() => vi.useRealTimers());
  it('creates one OPD encounter and token even when confirmation is repeated', () => {
    const service = new RegistrationService(':memory:');
    const first = service.register({ answers, actionId: 'same-action', syntheticAcknowledged: true });
    const again = service.register({ answers, actionId: 'same-action', syntheticAcknowledged: true });
    expect(again).toEqual(first);
    expect(first.token).toBe('GM-001');
    expect(service.get(first.encounterId)?.encounter.kind).toBe('opd');
    expect(service.get(first.encounterId)?.encounter.facts.find(f => f.kind === 'registration_name')?.source.exactText).toBe(answers.name);
    const second = service.register({ answers, actionId: 'next-action', syntheticAcknowledged: true });
    expect(second.token).toBe('GM-002');
    service.close();
  });

  it('rejects incomplete, unsafe, or non-synthetic input before any token is issued', () => {
    const service = new RegistrationService(':memory:');
    expect(() => service.register({ answers: { ...answers, mobile: 'maybe 9841023456' }, actionId: 'bad-answer', syntheticAcknowledged: true })).toThrow(/mobile/i);
    expect(() => service.register({ answers: { ...answers, problem: 'chest pain' }, actionId: 'danger-phrase', syntheticAcknowledged: true })).toThrow(/emergency/i);
    expect(() => service.register({ answers, actionId: 'real-input', syntheticAcknowledged: false })).toThrow(/synthetic/i);
    expect(service.list()).toHaveLength(0);
    service.close();
  });

  it('lets staff call the next token once and rejects a stale queue action', () => {
    const service = new RegistrationService(':memory:');
    const first = service.register({ answers, actionId: 'queue-first', syntheticAcknowledged: true });
    const second = service.register({ answers, actionId: 'queue-second', syntheticAcknowledged: true });
    expect(service.queue('GM').waiting.map(item => item.token)).toEqual([first.token, second.token]);
    expect(service.tokenStatus(second.encounterId)?.peopleAhead).toBe(1);
    const called = service.callNext({ departmentCode: 'GM', expectedRevision: 0, actionId: 'call-first' });
    expect(called.token).toBe(first.token);
    expect(service.callNext({ departmentCode: 'GM', expectedRevision: 0, actionId: 'call-first' })).toEqual(called);
    expect(service.tokenStatus(first.encounterId)?.status).toBe('called');
    expect(service.tokenStatus(second.encounterId)?.peopleAhead).toBe(0);
    expect(() => service.callNext({ departmentCode: 'GM', expectedRevision: 0, actionId: 'call-stale' })).toThrow(/queue changed/i);
    const next = service.callNext({ departmentCode: 'GM', expectedRevision: 1, actionId: 'call-second' });
    expect(next.token).toBe(second.token);
    service.close();
  });

  it('does not mistake a previous day token for a called token', () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-11-28T04:00:00Z'));
    const service = new RegistrationService(':memory:');
    const receipt = service.register({ answers, actionId: 'prior-day', syntheticAcknowledged: true });
    vi.setSystemTime(new Date('2026-11-29T04:00:00Z'));
    expect(service.tokenStatus(receipt.encounterId)?.status).toBe('expired');
    service.close();
  });

  it('stores OPD registration in the same encounter record used by the care and claims core', () => {
    const path = join(tmpdir(), `pakka-registration-${randomUUID()}.db`);
    const registration = new RegistrationService(path);
    const receipt = registration.register({ answers, actionId: 'shared-visit', syntheticAcknowledged: true });
    const visits = new VisitService(path);
    const shared = visits.get(receipt.encounterId);
    expect(shared?.encounter.kind).toBe('opd');
    expect(shared && canOpenClaim(shared.encounter)).toBe(false);
    visits.close(); registration.close(); unlinkSync(path);
  });

  it('delivers one synthetic safety alert and requires explicit nurse acknowledgment', () => {
    const service = new RegistrationService(':memory:');
    const created = service.createSafetyAlert({ exactText: 'I have chest pain', actionId: 'alert-first' });
    expect(created.status).toBe('pending');
    expect(created.exactText).toBe('I have chest pain');
    expect(service.createSafetyAlert({ exactText: 'I have chest pain', actionId: 'alert-first' })).toEqual(created);
    expect(service.listSafetyAlerts().filter(item => item.status === 'pending')).toHaveLength(1);
    expect(() => service.createSafetyAlert({ exactText: 'I have fever', actionId: 'alert-other' })).toThrow(/danger phrase/i);
    const acknowledged = service.acknowledgeSafetyAlert({ id: created.id, expectedRevision: 0, actionId: 'ack-first', reviewer: 'Demo Nurse' });
    expect(acknowledged.status).toBe('acknowledged');
    expect(acknowledged.reviewedBy).toBe('Demo Nurse');
    expect(service.acknowledgeSafetyAlert({ id: created.id, expectedRevision: 0, actionId: 'ack-first', reviewer: 'Demo Nurse' })).toEqual(acknowledged);
    expect(() => service.acknowledgeSafetyAlert({ id: created.id, expectedRevision: 0, actionId: 'ack-again', reviewer: 'Other Nurse' })).toThrow(/alert changed|already acknowledged/i);
    service.resetSyntheticRegistrations();
    expect(service.listSafetyAlerts()).toHaveLength(0);
    service.close();
  });
});
