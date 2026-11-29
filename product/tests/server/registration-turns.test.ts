import { describe, expect, it } from 'vitest';
import { randomUUID } from 'node:crypto';
import type { AiProvider, ExtractFieldsInput, FieldProposal } from '../../src/server/adapters/ai/types';
import { RegistrationService, SESSION_TTL_MS, SessionConflict, SessionNotFound } from '../../src/server/registration-service';
import { RegistrationTurns, parseTurnInput, type TurnInput } from '../../src/server/registration-turns';
import { newSessionState } from '../../src/domain/registration-turn';
import { consentTexts, ConsentRequired } from '../../src/domain/consent';
import { RegistrationRateLimited } from '../../src/server/registration-turns';

const consentFor = (language: TurnInput['language']) => ({ version: consentTexts[language].version, language, accepted: true });

/** Opening turns (no sessionId) carry the patient's consent, as the API requires. */
function turnInput(partial: Partial<TurnInput>): TurnInput {
  const input: TurnInput = { sessionId: null, language: 'en', exactText: '', field: null, sttLanguage: null, actionId: randomUUID(), ...partial };
  return input.sessionId === null && !('consent' in partial) ? { ...input, consent: consentFor(input.language) } : input;
}

class FakeAi implements AiProvider {
  readonly name = 'claude' as const;
  calls: ExtractFieldsInput[] = [];
  constructor(private readonly answer: FieldProposal[] | null) {}
  async extractFields(input: ExtractFieldsInput) { this.calls.push(input); return this.answer; }
  async translate() { return null; }
}

async function register(turns: RegistrationTurns, language: TurnInput['language'], answers: string[]) {
  let view = await turns.turn(turnInput({ language }));
  for (const exactText of answers) view = await turns.turn(turnInput({ sessionId: view.sessionId, language: view.language, exactText }));
  return view;
}

describe('server-side registration turns', () => {
  it('runs a Tamil registration keylessly and issues a token with the spoken language recorded', async () => {
    const service = new RegistrationService(':memory:');
    const turns = new RegistrationTurns(service, null);
    const view = await register(turns, 'ta', ['என் பெயர் முருகன்', '72', 'ஆண்', '9841023456', 'தாம்பரம், தமிழ்நாடு', 'fever and cough', 'மூன்று நாளா']);
    expect(view.readback).not.toBeNull();
    expect(view.extractor).toBe('rules');
    const receipt = service.registerSession({ sessionId: view.sessionId, actionId: randomUUID(), syntheticAcknowledged: true });
    expect(receipt).toMatchObject({ token: 'GM-001', language: 'ta' });
    const facts = service.get(receipt.encounterId)!.encounter.facts;
    expect(facts.find(fact => fact.kind === 'registration_name')?.source.exactText).toBe('என் பெயர் முருகன்');
    expect(facts.find(fact => fact.kind === 'registration_language')?.value).toBe('ta');
    service.close();
  });

  it('replays a repeated action ID without changing the session twice', async () => {
    const service = new RegistrationService(':memory:');
    const turns = new RegistrationTurns(service, null);
    const opened = await turns.turn(turnInput({}));
    const input = turnInput({ sessionId: opened.sessionId, exactText: 'Ramesh Nayak' });
    const first = await turns.turn(input);
    const again = await turns.turn(input);
    expect(again).toEqual(first);
    expect(service.getSession(opened.sessionId)?.revision).toBe(2);
    await expect(turns.turn({ ...input, exactText: 'Someone Else' })).rejects.toThrow(/reused/i);
    service.close();
  });

  it('creates exactly one nurse alert for a danger phrase and refuses to issue a token', async () => {
    const service = new RegistrationService(':memory:');
    const turns = new RegistrationTurns(service, null);
    const opened = await turns.turn(turnInput({ language: 'hi' }));
    const danger = turnInput({ sessionId: opened.sessionId, language: 'hi', exactText: 'मेरे सीने में दर्द है' });
    const view = await turns.turn(danger);
    await turns.turn(danger);
    expect(view.warning?.alertId).toBeTruthy();
    expect(service.listSafetyAlerts()).toHaveLength(1);
    expect(() => service.registerSession({ sessionId: opened.sessionId, actionId: randomUUID(), syntheticAcknowledged: true }))
      .toThrow(/emergency|Missing/);
    service.close();
  });

  it('uses AI proposals for several fields but only asks the AI for missing fields', async () => {
    const service = new RegistrationService(':memory:');
    const ai = new FakeAi([
      { field: 'name', value: 'Ramesh Nayak', sourceWords: 'Ramesh Nayak' },
      { field: 'age', value: '45', sourceWords: '45' },
    ]);
    const turns = new RegistrationTurns(service, ai);
    const opened = await turns.turn(turnInput({}));
    expect(ai.calls).toHaveLength(0);
    const view = await turns.turn(turnInput({ sessionId: opened.sessionId, exactText: 'I am Ramesh Nayak, 45' }));
    expect(view).toMatchObject({ extractor: 'claude', filledThisTurn: ['name', 'age'] });
    expect(ai.calls[0]).toMatchObject({ askedField: 'name', onlyField: null });
    expect(ai.calls[0].missingFields).toContain('mobile');
    service.close();
  });

  it('falls back to the rules when the AI fails', async () => {
    const service = new RegistrationService(':memory:');
    const turns = new RegistrationTurns(service, new FakeAi(null));
    const opened = await turns.turn(turnInput({}));
    const view = await turns.turn(turnInput({ sessionId: opened.sessionId, exactText: 'Ramesh Nayak' }));
    expect(view).toMatchObject({ extractor: 'rules', filledThisTurn: ['name'] });
    service.close();
  });

  it('rejects unknown, expired or concurrently changed sessions', async () => {
    const service = new RegistrationService(':memory:');
    const turns = new RegistrationTurns(service, null);
    await expect(turns.turn(turnInput({ sessionId: randomUUID(), exactText: 'Ramesh' }))).rejects.toBeInstanceOf(SessionNotFound);
    const session = service.createSession(newSessionState('en'), Date.now() - SESSION_TTL_MS - 1000);
    expect(service.getSession(session.id)).toBeNull();
    const live = service.createSession(newSessionState('en'));
    service.saveTurn({ sessionId: live.id, expectedRevision: 0, actionId: randomUUID(), fingerprint: 'a', state: live.state, result: {} });
    expect(() => service.saveTurn({ sessionId: live.id, expectedRevision: 0, actionId: randomUUID(), fingerprint: 'b', state: live.state, result: {} }))
      .toThrow(SessionConflict);
    service.close();
  });

  it('starts nothing without consent to the current text, and links the consent to the visit', async () => {
    const service = new RegistrationService(':memory:');
    const turns = new RegistrationTurns(service, null);
    await expect(turns.turn(turnInput({ consent: undefined }))).rejects.toBeInstanceOf(ConsentRequired);
    await expect(turns.turn(turnInput({ consent: { ...consentFor('hi'), accepted: false }, language: 'hi' }))).rejects.toThrow(/consent/i);
    await expect(turns.turn(turnInput({ consent: { ...consentFor('ta'), version: '2020-01-01' }, language: 'ta' }))).rejects.toThrow(/changed/);
    await expect(turns.turn(turnInput({ consent: consentFor('ta') }), { dataMode: 'real', client: 'kiosk' })).rejects.toThrow(/not been approved/);
    expect(service.list()).toHaveLength(0);

    const view = await register(turns, 'hi', ['रमेश नायक', '45', 'पुरुष', '9841023456', 'गंजाम, ओडिशा', 'fever', '3 दिन']);
    expect(service.consentFor({ sessionId: view.sessionId })).toMatchObject({ language: 'hi', version: consentTexts.hi.version, recordedBy: null });
    const receipt = service.registerSession({ sessionId: view.sessionId, actionId: randomUUID(), syntheticAcknowledged: true });
    expect(service.consentFor({ encounterId: receipt.encounterId })).toMatchObject({ language: 'hi' });
    service.close();
  });

  it('records the desk user for assisted registration and rate-limits new kiosk sessions per device', async () => {
    const service = new RegistrationService(':memory:');
    const turns = new RegistrationTurns(service, null);
    const assisted = await turns.turn(turnInput({}), { dataMode: 'synthetic', client: 'desk-pc', recordedBy: { id: 'u_desk', name: 'Desk Anu' } });
    expect(service.consentFor({ sessionId: assisted.sessionId })?.recordedBy).toBe('Desk Anu');
    for (let i = 0; i < 30; i++) await turns.turn(turnInput({}), { dataMode: 'synthetic', client: 'kiosk-1' });
    await expect(turns.turn(turnInput({}), { dataMode: 'synthetic', client: 'kiosk-1' })).rejects.toBeInstanceOf(RegistrationRateLimited);
    expect((await turns.turn(turnInput({}), { dataMode: 'synthetic', client: 'kiosk-2' })).sessionId).toBeTruthy();
    service.close();
  });

  it('validates turn input at the boundary', () => {
    const ok = { language: 'hi', exactText: 'हाँ', actionId: randomUUID() };
    expect(parseTurnInput(ok)).toMatchObject({ sessionId: null, field: null, language: 'hi' });
    expect(() => parseTurnInput({ ...ok, language: 'te' })).toThrow(/language/i);
    expect(() => parseTurnInput({ ...ok, field: 'blood_group' })).toThrow(/field/i);
    expect(() => parseTurnInput({ ...ok, exactText: 'x'.repeat(301) })).toThrow(/300/);
    expect(() => parseTurnInput({ ...ok, actionId: 'short' })).toThrow(/action/i);
    // Empty text with a session is the "language picked on screen" re-ask (contract §6).
    expect(parseTurnInput({ ...ok, sessionId: randomUUID(), exactText: '' })).toMatchObject({ exactText: '' });
  });

  it('re-asks the current question in a language picked on screen and keeps every field', async () => {
    const service = new RegistrationService(':memory:');
    const turns = new RegistrationTurns(service, null);
    const view = await register(turns, 'en', ['Ramesh Nayak', '45']);
    const picked = await turns.turn(turnInput({ sessionId: view.sessionId, language: 'ta', exactText: '' }));
    expect(picked).toMatchObject({ language: 'ta', switched: true, filledThisTurn: [], error: null });
    expect(picked.nextQuestion?.field).toBe('sex');
    expect(picked.nextQuestion?.text).toMatch(/[஀-௿]/);
    expect(picked.fields.name?.value).toBe('Ramesh Nayak');
    const same = await turns.turn(turnInput({ sessionId: view.sessionId, language: 'ta', exactText: '' }));
    expect(same.switched).toBe(false);
    service.close();
  });
});
