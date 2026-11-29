import { randomUUID } from 'node:crypto';
import { rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { AiProvider, TranslateInput } from '../../src/server/adapters/ai/types';
import { AuthStore } from '../../src/server/auth-store';
import { BridgeService } from '../../src/server/bridge-service';
import { RegistrationService } from '../../src/server/registration-service';
import { VisitService } from '../../src/server/visit-service';

const ORIGIN = 'http://localhost';
const PASSWORD = 'correct horse battery';
type Global = Record<string, unknown>;

class FakeTranslator implements AiProvider {
  readonly name = 'claude' as const;
  calls: TranslateInput[] = [];
  async extractFields() { return null; }
  async translate(input: TranslateInput) { this.calls.push(input); return `[${input.to}] ${input.text}`; }
}

let path: string;
let auth: AuthStore;
let registration: RegistrationService;
let visits: VisitService;
let visitId: string;
let patientCookie: string;
let doctorCookie: string;

async function login(username: string, password: string) {
  const { POST } = await import('../../src/app/api/auth/login/route');
  const response = await POST(new Request(`${ORIGIN}/api/auth/login`, { method: 'POST', headers: { origin: ORIGIN, 'content-type': 'application/json' },
    body: JSON.stringify({ username, password }) }));
  return response.headers.get('set-cookie')!.split(';')[0];
}

function setup(ai: AiProvider | null) {
  (globalThis as Global).pakkaBridge = new BridgeService(ai, path);
}

beforeEach(async () => {
  vi.stubEnv('PAKKA_DATA_MODE', '');
  path = join(tmpdir(), `pakka-bridge-${randomUUID()}.db`);
  registration = new RegistrationService(path);
  visits = new VisitService(path);
  auth = new AuthStore(path);
  Object.assign(globalThis as Global, { pakkaAuthStore: auth, pakkaRegistrationService: registration, pakkaDemoService: visits });
  auth.createUser({ username: 'dr.meera', name: 'Dr Meera', role: 'doctor', password: PASSWORD, mustChangePassword: false });
  const receipt = registration.register({ actionId: randomUUID(), syntheticAcknowledged: true,
    answers: { name: 'Ramesh Nayak', age: '45', sex: 'male', mobile: '9841023456', location: 'Ganjam', problem: 'Fever', duration: '3 days' } });
  visitId = receipt.encounterId;
  auth.createPatientWithPassword(visitId, 'Ramesh Nayak', 'ramesh-pass-1');
  patientCookie = await login(auth.patientForVisit(visitId)!, 'ramesh-pass-1');
  doctorCookie = await login('dr.meera', PASSWORD);
});
afterEach(() => {
  vi.unstubAllEnvs();
  (globalThis as Global & { pakkaBridge?: BridgeService }).pakkaBridge?.close();
  for (const key of ['pakkaAuthStore', 'pakkaRegistrationService', 'pakkaDemoService', 'pakkaBridge']) delete (globalThis as Global)[key];
  auth.close(); registration.close(); visits.close();
  rmSync(path, { force: true });
});

async function say(cookie: string, speaker: 'doctor' | 'patient', language: string, exactText: string) {
  const { POST } = await import('../../src/app/api/visits/[id]/bridge/route');
  const response = await POST(new Request(`${ORIGIN}/api/visits/${visitId}/bridge`, { method: 'POST',
    headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ speaker, language, exactText, actionId: randomUUID() }) }), { params: Promise.resolve({ id: visitId }) });
  return { status: response.status, turn: await response.json() };
}

async function turns(cookie: string, view: 'doctor' | 'patient') {
  const { GET } = await import('../../src/app/api/visits/[id]/bridge/route');
  const response = await GET(new Request(`${ORIGIN}/api/visits/${visitId}/bridge?view=${view}`, { headers: { cookie } }), { params: Promise.resolve({ id: visitId }) });
  return { status: response.status, body: await response.json() };
}

describe('doctor–patient bridge (P6)', () => {
  it('without keys: no translation, the patient sees the doctor\'s own non-clinical words, never clinical ones', async () => {
    setup(null);
    const patient = await say(patientCookie, 'patient', 'hi', 'मुझे रात में ज़्यादा बुखार आता है');
    expect(patient).toMatchObject({ status: 201, turn: { speaker: 'patient', translation: { language: 'en', text: null, method: 'none', status: 'shown' } } });
    const greeting = await say(doctorCookie, 'doctor', 'en', 'Please sit down, I will examine you now');
    expect(greeting.turn).toMatchObject({ clinical: false, translation: { language: 'hi', method: 'none', status: 'shown' } });
    const dose = await say(doctorCookie, 'doctor', 'en', 'Take paracetamol 500 mg three times a day');
    expect(dose.turn).toMatchObject({ clinical: true, translation: { text: null, method: 'none', status: 'withheld' } });
    const seen = await turns(patientCookie, 'patient');
    expect(seen.body.turns.map((turn: { exactText: string }) => turn.exactText)).toEqual([patient.turn.exactText, greeting.turn.exactText]);
    expect((await turns(doctorCookie, 'doctor')).body.turns).toHaveLength(3);
  });

  it('with a translator: doctor translations wait for approval; clinical words are never sent to it', async () => {
    const ai = new FakeTranslator();
    setup(ai);
    await say(patientCookie, 'patient', 'ta', 'எனக்கு இரவில் காய்ச்சல்');
    const proposed = await say(doctorCookie, 'doctor', 'en', 'Please rest well and drink water');
    expect(proposed.turn.translation).toEqual({ language: 'ta', text: '[ta] Please rest well and drink water', method: 'ai', status: 'proposed', draft: true });
    expect((await turns(patientCookie, 'patient')).body.turns.some((turn: { id: string }) => turn.id === proposed.turn.id)).toBe(false);
    await say(doctorCookie, 'doctor', 'en', 'Do not take ibuprofen');
    expect(ai.calls.map(call => call.text)).toEqual(['எனக்கு இரவில் காய்ச்சல்', 'Please rest well and drink water']);

    const { POST } = await import('../../src/app/api/visits/[id]/bridge/[turnId]/approve/route');
    const approve = (cookie: string, turnId: string) => POST(new Request(`${ORIGIN}/api/visits/${visitId}/bridge/${turnId}/approve`, { method: 'POST',
      headers: { origin: ORIGIN, cookie, 'content-type': 'application/json' }, body: JSON.stringify({ actionId: randomUUID() }) }),
      { params: Promise.resolve({ id: visitId, turnId }) });
    expect((await approve(patientCookie, proposed.turn.id)).status).toBe(403);
    const approved = await (await approve(doctorCookie, proposed.turn.id)).json();
    expect(approved.translation.status).toBe('approved');
    expect((await turns(patientCookie, 'patient')).body.turns.map((turn: { id: string }) => turn.id)).toContain(proposed.turn.id);
  });

  it('keeps each side to its role: a patient cannot speak as the doctor or read the doctor view', async () => {
    setup(null);
    expect((await say(patientCookie, 'doctor', 'en', 'I am the doctor now')).status).toBe(403);
    expect((await turns(patientCookie, 'doctor')).status).toBe(403);
    expect((await say(doctorCookie, 'doctor', 'hi', 'नमस्ते')).status).toBe(422); // doctor turns are English in Phase 2
    expect((await say(patientCookie, 'patient', 'en', 'x'.repeat(501))).status).toBe(422);
  });
});
