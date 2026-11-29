import { describe, expect, it } from 'vitest';
import { caseStatus, checkEvent, claimCountdown, nextSteps, type CaseEvent, type CaseEventKind } from '../../src/domain/claim-case';

const rule = { id: 'demo', version: 'synthetic-1', claimTargetDays: 7, claimTargetSource: 'Illustrative demo reminder' };
const NOW = new Date('2026-11-29T12:00:00.000Z');
let n = 0;
const event = (kind: CaseEventKind, at: string, extra: Partial<CaseEvent> = {}): CaseEvent => ({
  id: `e${++n}`, kind, at, reference: null, note: null, recordedBy: { name: 'Mitra Priya', role: 'desk' }, recordedAt: at, withdrawn: null, ...extra,
});

describe('Ayushman desk case steps (B12)', () => {
  it('follows the portal steps in order, and only what staff entered decides the status', () => {
    const events: CaseEvent[] = [];
    expect(caseStatus(events)).toBe('not_started');
    expect(nextSteps(events, NOW)).toEqual(['admitted']);
    events.push(event('admitted', '2026-11-20T09:00:00.000Z'));
    expect(nextSteps(events, NOW)).toEqual(['preauth_requested', 'discharged']);
    events.push(event('preauth_requested', '2026-11-20T10:00:00.000Z', { reference: 'PA-123' }));
    expect(caseStatus(events)).toBe('preauth_pending');
    events.push(event('preauth_query', '2026-11-20T15:00:00.000Z', { note: 'Send the ECG report' }));
    expect(caseStatus(events)).toBe('preauth_query');
    events.push(event('preauth_query_answered', '2026-11-20T16:00:00.000Z', { note: 'ECG uploaded' }));
    expect(caseStatus(events)).toBe('preauth_pending');
    events.push(event('preauth_approved', '2026-11-21T09:00:00.000Z', { reference: 'PA-123' }));
    events.push(event('discharged', '2026-11-24T10:00:00.000Z'));
    expect(caseStatus(events)).toBe('discharged');
    expect(nextSteps(events, NOW)).toEqual(['claim_submitted']); // no pre-authorisation query once it is decided
  });

  it('refuses steps out of order, missing references, future times and contradictions', () => {
    const admitted = [event('admitted', '2026-11-20T09:00:00.000Z')];
    const at = '2026-11-21T09:00:00.000Z';
    expect(() => checkEvent([], { kind: 'discharged', at, reference: null, note: null }, NOW)).toThrow(/needs "Admitted" first/);
    expect(() => checkEvent(admitted, { kind: 'preauth_requested', at, reference: null, note: null }, NOW)).toThrow(/portal reference/);
    expect(() => checkEvent(admitted, { kind: 'discharged', at: '2026-11-19T09:00:00.000Z', reference: null, note: null }, NOW)).toThrow(/cannot be before/);
    expect(() => checkEvent(admitted, { kind: 'discharged', at: '2026-12-25T09:00:00.000Z', reference: null, note: null }, NOW)).toThrow(/future/);
    expect(() => checkEvent(admitted, { kind: 'admitted', at, reference: null, note: null }, NOW)).toThrow(/already recorded/);
    const rejected = [...admitted, event('preauth_requested', at, { reference: 'PA-1' }), event('preauth_rejected', at, { note: 'Not covered' })];
    expect(() => checkEvent(rejected, { kind: 'preauth_approved', at, reference: 'PA-1', note: null }, NOW)).toThrow(/already shows .* rejected/);
    // A claim needs both discharge and an approved pre-authorisation.
    const discharged = [...admitted, event('discharged', at)];
    expect(() => checkEvent(discharged, { kind: 'claim_submitted', at, reference: 'CL-1', note: null }, NOW)).toThrow(/approved" first/);
  });

  it('a withdrawn step no longer counts', () => {
    const events = [event('admitted', '2026-11-20T09:00:00.000Z', { withdrawn: { at: 'x', by: { name: 'Mitra Priya', role: 'desk' }, reason: 'Wrong patient' } })];
    expect(caseStatus(events)).toBe('not_started');
    expect(nextSteps(events, NOW)).toEqual(['admitted']);
  });

  it('the claim reminder counts from discharge, is labelled illustrative, and never says rejected', () => {
    expect(claimCountdown([], rule, NOW)).toBeNull();
    const running = claimCountdown([event('discharged', '2026-11-27T12:00:00.000Z')], rule, NOW)!;
    expect(running).toMatchObject({ state: 'running', overdue: false, remainingHours: 120, illustrative: true, deadline: '2026-12-04T12:00:00.000Z',
      text: '5 days 0 hours left of the 7-day target for preparing the claim.' });
    const late = claimCountdown([event('discharged', '2026-11-20T12:00:00.000Z')], rule, NOW)!;
    expect(late).toMatchObject({ state: 'past_target', overdue: true, text: 'Past the 7-day target: check the applicable rules. This is a reminder, not a rejection.' });
    const done = claimCountdown([event('discharged', '2026-11-20T12:00:00.000Z'), event('claim_submitted', '2026-11-29T10:00:00.000Z')], rule, NOW)!;
    expect(done).toMatchObject({ state: 'submitted', overdue: false });
  });
});
