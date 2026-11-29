import { randomUUID } from 'node:crypto';
import { readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { callerMobile } from '../../src/domain/phone';
import { AuthStore } from '../../src/server/auth-store';
import { Erasure } from '../../src/server/erasure';
import { PhoneService } from '../../src/server/phone-service';
import { RegistrationService } from '../../src/server/registration-service';
import { RegistrationTurns } from '../../src/server/registration-turns';

let path: string;
let auth: AuthStore;
let registration: RegistrationService;
let phone: PhoneService;

beforeEach(() => {
  vi.stubEnv('PAKKA_DATA_MODE', '');
  vi.stubEnv('PAKKA_DATA_KEY', Buffer.alloc(32, 5).toString('base64'));
  path = join(tmpdir(), `pakka-phone-${randomUUID()}.db`);
  auth = new AuthStore(path);
  registration = new RegistrationService(path);
  const turns = new RegistrationTurns(registration, null);
  phone = new PhoneService({ turns: () => turns, registration: () => registration, auth: () => auth, dataMode: () => 'synthetic' }, path);
});
afterEach(() => {
  vi.unstubAllEnvs();
  auth.close(); registration.close(); phone.close();
  rmSync(path, { force: true });
});

const id = () => randomUUID();

describe('phone registration (B7)', () => {
  it('reads caller ID as an Indian mobile only when it is one', () => {
    expect(callerMobile('+91 98410 23456')).toBe('9841023456');
    expect(callerMobile('09841023456')).toBe('9841023456');
    expect(callerMobile('044 2345 6789')).toBeNull(); // a landline
  });

  it('registers a caller in Hindi: language, spoken consent, questions with keypad numbers, read-back, token and SMS', async () => {
    let call = await phone.start({ callerNumber: '+91 98410 23456', syntheticAcknowledged: true, actionId: id() });
    expect(call).toMatchObject({ status: 'active', step: 'language', gather: { input: 'digits', maxDigits: 1 } });
    const press = (digits: string) => phone.input(call.callId, { digits, actionId: id() });
    const say = (speech: string) => phone.input(call.callId, { speech, actionId: id() });

    call = await press('2');
    expect(call).toMatchObject({ step: 'consent', language: 'hi', say: { language: 'hi', text: expect.stringContaining('सहमत होने के लिए 1 दबाएं') } });
    call = await press('1');
    expect(call).toMatchObject({ step: 'question', gather: { input: 'speech' } });
    call = await say('रमेश नायक');
    expect(call.gather).toEqual({ input: 'digits', maxDigits: 3, finishOnKey: '#' }); // age on the keypad
    call = await press('45#');
    call = await say('पुरुष');
    expect(call.gather).toEqual({ input: 'digits', maxDigits: 10, finishOnKey: null }); // mobile
    call = await press('*'); // the number the caller is calling from
    call = await say('गंजाम, ओडिशा');
    call = await say('बुखार');
    call = await say('3 दिन');
    expect(call).toMatchObject({ step: 'confirm', say: { text: expect.stringContaining('9, 8, 4, 1, 0, 2, 3, 4, 5, 6') } });

    const done = await press('1');
    expect(done).toMatchObject({ status: 'completed', step: 'done', gather: null,
      receipt: { token: expect.stringMatching(/^GM-\d{3}$/), department: 'General Medicine' },
      sms: { to: '9841023456', simulated: true, language: 'hi', text: expect.stringMatching(/P-\d{7}/) } });
    expect(registration.consentFor({ encounterId: done.receipt!.encounterId })).toMatchObject({ language: 'hi', recordedBy: null });
    await expect(press('1')).rejects.toThrow(/ended/);

    // The caller's number and words are encrypted at rest; erasing the visit removes the call.
    const file = readFileSync(path).toString('latin1');
    expect(file).not.toContain('98410 23456');
    expect(readFileSync(path).toString('utf8')).not.toContain('रमेश नायक');
    const erasure = new Erasure(path);
    try { expect(erasure.eraseVisit(done.receipt!.encounterId, 'admin u_1', 'test').erased).toBe(true); } finally { erasure.close(); }
    await expect(phone.input(call.callId, { digits: '1', actionId: id() })).rejects.toThrow(/No such call/);
  });

  it('never guesses: unclear answers are asked again, three misses send the caller to the desk', async () => {
    let call = await phone.start({ callerNumber: '+91 98410 23456', syntheticAcknowledged: true, actionId: id() });
    call = await phone.input(call.callId, { digits: '9', actionId: id() });
    expect(call).toMatchObject({ step: 'language', say: { text: expect.stringContaining('Sorry, I did not get that.') } });
    call = await phone.input(call.callId, { digits: '1', actionId: id() });
    call = await phone.input(call.callId, { digits: '1', actionId: id() });
    call = await phone.input(call.callId, { speech: 'Ramesh Nayak', actionId: id() });
    call = await phone.input(call.callId, { digits: '200#', actionId: id() }); // not a possible age
    expect(call).toMatchObject({ step: 'question', gather: { maxDigits: 3 } });
    call = await phone.input(call.callId, { digits: '#', actionId: id() });
    call = await phone.input(call.callId, { digits: '999#', actionId: id() });
    expect(call).toMatchObject({ status: 'ended', say: { text: expect.stringContaining('registration desk') } });
  });

  it('a danger phrase ends the call with the emergency message and a nurse alert', async () => {
    let call = await phone.start({ callerNumber: '9841023456', syntheticAcknowledged: true, actionId: id() });
    call = await phone.input(call.callId, { digits: '1', actionId: id() });
    call = await phone.input(call.callId, { digits: '1', actionId: id() });
    call = await phone.input(call.callId, { speech: 'I have chest pain', actionId: id() });
    expect(call).toMatchObject({ status: 'ended', alertId: expect.any(String) });
    expect(registration.listSafetyAlerts()[0]).toMatchObject({ id: call.alertId, exactText: 'I have chest pain' });
  });

  it('declining consent saves nothing; a repeated input returns the same reply; synthetic mode needs the acknowledgment', async () => {
    await expect(phone.start({ callerNumber: '9841023456', syntheticAcknowledged: false, actionId: id() })).rejects.toThrow(/acknowledgment/);
    let call = await phone.start({ callerNumber: '9841023456', syntheticAcknowledged: true, actionId: id() });
    const actionId = id();
    const first = await phone.input(call.callId, { digits: '3', actionId });
    expect(await phone.input(call.callId, { digits: '3', actionId })).toEqual(first);
    call = await phone.input(call.callId, { digits: '2', actionId: id() });
    expect(call).toMatchObject({ status: 'ended', say: { language: 'ta' } });
    expect(registration.consentFor({ sessionId: 'none' })).toBeNull();
  });
});
