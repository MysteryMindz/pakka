// Phone registration (B7, docs/api-contract-phone.md). A call is a small state machine over the same registration
// turns as the kiosk: language → consent → one question at a time → read-back → token. It is shaped like a telephony
// webhook (say this, then gather digits or speech) so a real provider can drive it later; today the browser simulator does.
import { createHash, randomUUID } from 'node:crypto';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { consentTexts, spokenConsent } from '../domain/consent';
import type { LanguageCode } from '../domain/languages';
import { callerMobile, gatherFor, joinSay, LANGUAGE_KEYS, line, MAX_TRIES, type CallStep, type Gather, type Say } from '../domain/phone';
import type { RegistrationField } from '../domain/registration';
import type { TurnView } from '../domain/registration-turn';
import { defaultDatabasePath, type AuthStore } from './auth-store';
import { openText, sealText } from './data-crypto';
import type { RegistrationService } from './registration-service';
import type { RegistrationTurns } from './registration-turns';

interface CallState {
  step: CallStep;
  language: LanguageCode;
  sessionId: string | null;
  field: RegistrationField | null;
  tries: number;
  synthetic: boolean;
}
export interface CallView {
  callId: string;
  status: 'active' | 'completed' | 'ended';
  step: CallStep;
  language: LanguageCode;
  say: Say;
  gather: Gather;
  receipt?: { encounterId: string; token: string; department: string; room: string };
  /** No SMS provider is connected: the message is returned for the simulator to show, marked simulated. */
  sms?: { to: string; text: string; language: LanguageCode; draft: boolean; simulated: true };
  alertId?: string | null;
}

export class PhoneRefusal extends Error {
  constructor(readonly status: number, readonly reason: string, message: string) { super(message); this.name = 'PhoneRefusal'; }
}

export interface PhoneDeps { turns: () => RegistrationTurns; registration: () => RegistrationService; auth: () => AuthStore; dataMode: () => 'synthetic' | 'real'; }

export class PhoneService {
  private readonly db: DatabaseSync;

  constructor(private readonly deps: PhoneDeps, path = defaultDatabasePath()) {
    if (path !== ':memory:') mkdirSync(dirname(path), { recursive: true });
    this.db = new DatabaseSync(path);
    this.db.exec(`
      PRAGMA busy_timeout = 5000;
      CREATE TABLE IF NOT EXISTS phone_calls (
        id TEXT PRIMARY KEY,
        caller TEXT NOT NULL,
        state TEXT NOT NULL,
        status TEXT NOT NULL CHECK (status IN ('active', 'completed', 'ended')),
        encounter_id TEXT,
        created_at INTEGER NOT NULL,
        updated_at INTEGER NOT NULL
      );
      CREATE TABLE IF NOT EXISTS phone_inputs (
        action_id TEXT PRIMARY KEY,
        call_id TEXT NOT NULL,
        fingerprint TEXT NOT NULL,
        response TEXT NOT NULL
      );
      CREATE INDEX IF NOT EXISTS phone_inputs_call ON phone_inputs (call_id);
    `);
  }

  close(): void { this.db.close(); }

  private load(callId: string): { caller: string; state: CallState; status: CallView['status'] } | null {
    const row = this.db.prepare('SELECT * FROM phone_calls WHERE id = ?').get(callId) as { caller: string; state: string; status: CallView['status'] } | undefined;
    return row ? { caller: openText(row.caller, 'phone_call'), state: JSON.parse(openText(row.state, 'phone_call')) as CallState, status: row.status } : null;
  }

  private save(callId: string, state: CallState, status: CallView['status'], encounterId: string | null = null): void {
    this.db.prepare('UPDATE phone_calls SET state = ?, status = ?, encounter_id = COALESCE(?, encounter_id), updated_at = ? WHERE id = ?')
      .run(sealText(JSON.stringify(state), 'phone_call'), status, encounterId, Date.now(), callId);
  }

  private view(callId: string, state: CallState, status: CallView['status'], say: Say, gather: Gather, extra: Partial<CallView> = {}): CallView {
    return { callId, status, step: state.step, language: state.language, say, gather, ...extra };
  }

  /** Remembers each input's answer, so a repeated request (same action ID) gets the same reply and changes nothing. */
  private async once(callId: string, actionId: string, input: unknown, run: () => Promise<CallView>): Promise<CallView> {
    if (!/^[A-Za-z0-9-]{8,100}$/.test(actionId)) throw new PhoneRefusal(422, 'invalid', 'A valid action ID is required.');
    const fingerprint = createHash('sha256').update(JSON.stringify([callId, input])).digest('hex');
    const prior = this.db.prepare('SELECT fingerprint, response FROM phone_inputs WHERE action_id = ?').get(actionId) as { fingerprint: string; response: string } | undefined;
    if (prior) {
      if (prior.fingerprint !== fingerprint) throw new PhoneRefusal(422, 'invalid', 'This action ID was already used for another input.');
      return JSON.parse(openText(prior.response, 'phone_call')) as CallView;
    }
    const result = await run();
    this.db.prepare('INSERT INTO phone_inputs (action_id, call_id, fingerprint, response) VALUES (?, ?, ?, ?)')
      .run(actionId, callId, fingerprint, sealText(JSON.stringify(result), 'phone_call'));
    return result;
  }

  /** P1: the call is answered. Synthetic mode needs the caller to acknowledge it is a demo. */
  async start(input: { callerNumber: string; syntheticAcknowledged: boolean; actionId: string }): Promise<CallView> {
    const caller = input.callerNumber.trim();
    if (!caller || caller.length > 20 || !/^[+\d\s()-]+$/.test(caller)) throw new PhoneRefusal(422, 'invalid', 'callerNumber must be a phone number.');
    if (this.deps.dataMode() === 'synthetic' && !input.syntheticAcknowledged) throw new PhoneRefusal(422, 'invalid', 'Synthetic demo acknowledgment required; do not enter real patient data.');
    const callId = randomUUID();
    const state: CallState = { step: 'language', language: 'en', sessionId: null, field: null, tries: 0, synthetic: input.syntheticAcknowledged };
    return this.once(callId, input.actionId, { start: caller }, async () => {
      const now = Date.now();
      this.db.prepare('INSERT INTO phone_calls (id, caller, state, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?)')
        .run(callId, sealText(caller, 'phone_call'), sealText(JSON.stringify(state), 'phone_call'), 'active', now, now);
      return this.view(callId, state, 'active', line('welcome', 'en'), { input: 'digits', maxDigits: 1, finishOnKey: null });
    });
  }

  /** P2: one keypad entry or one spoken answer. */
  async input(callId: string, input: { digits?: string | null; speech?: string | null; actionId: string }): Promise<CallView> {
    const digits = typeof input.digits === 'string' ? input.digits.trim() : '';
    const speech = typeof input.speech === 'string' ? input.speech.trim() : '';
    if (digits && !/^[\d*#]{1,12}$/.test(digits)) throw new PhoneRefusal(422, 'invalid', 'digits are 0-9, * and #.');
    if (speech.length > 300) throw new PhoneRefusal(422, 'invalid', 'speech is at most 300 characters.');
    return this.once(callId, input.actionId, { digits, speech }, async () => {
      const call = this.load(callId);
      if (!call) throw new PhoneRefusal(404, 'not_found', 'No such call.');
      if (call.status !== 'active') throw new PhoneRefusal(409, 'call_over', 'This call has ended.');
      return this.step(callId, call.caller, call.state, digits.replace(/#$/, ''), speech, input.actionId);
    });
  }

  /** P3: the caller hangs up. A registration in progress is left unfinished (housekeeping removes it). */
  hangUp(callId: string): void {
    const call = this.load(callId);
    if (call && call.status === 'active') this.save(callId, { ...call.state, step: 'ended' }, 'ended');
  }

  private retry(callId: string, state: CallState, prompt: Say, gather: Gather, before: Say | null = null): CallView {
    const tries = state.tries + 1;
    if (tries >= MAX_TRIES) return this.end(callId, state, line('tooManyTries', state.language));
    const next = { ...state, tries };
    this.save(callId, next, 'active');
    return this.view(callId, next, 'active', joinSay([before ?? line('notUnderstood', state.language), prompt], state.language), gather);
  }

  private end(callId: string, state: CallState, say: Say, extra: Partial<CallView> = {}, status: CallView['status'] = 'ended'): CallView {
    const ended = { ...state, step: status === 'completed' ? 'done' as const : 'ended' as const };
    this.save(callId, ended, status, extra.receipt?.encounterId ?? null);
    return this.view(callId, ended, status, say, null, extra);
  }

  private consentPrompt(language: LanguageCode): Say {
    const consent = consentTexts[language];
    return joinSay([{ text: spokenConsent(consent), language, draft: consent.status !== 'approved' }, line('consentKeys', language)], language);
  }

  private questionPrompt(view: TurnView): { say: Say; gather: Gather } {
    const field = view.nextQuestion!.field;
    const question: Say = { text: view.nextQuestion!.text, language: view.language, draft: false };
    const hint = field === 'age' ? line('ageKeys', view.language) : field === 'mobile' ? line('mobileKeys', view.language) : line('speakAfter', view.language);
    return { say: joinSay([question, hint], view.language), gather: gatherFor(field) };
  }

  /** Turns a registration turn's result into what the line says next. */
  private afterTurn(callId: string, state: CallState, view: TurnView, before: Say | null = null): CallView {
    const language = view.language;
    if (view.warning) {
      return this.end(callId, { ...state, language }, { text: view.warning.message, language, draft: language !== 'en' }, { alertId: view.warning.alertId });
    }
    if (view.readback) {
      const next: CallState = { ...state, language, sessionId: view.sessionId, step: 'confirm', field: null, tries: 0 };
      this.save(callId, next, 'active');
      return this.view(callId, next, 'active', joinSay([{ text: view.readback.spokenText, language, draft: language !== 'en' }, line('confirmKeys', language)], language),
        { input: 'digits', maxDigits: 1, finishOnKey: null });
    }
    const prompt = this.questionPrompt(view);
    const field = view.nextQuestion!.field;
    if (view.error) {
      return this.retry(callId, { ...state, language, sessionId: view.sessionId, step: 'question', field }, prompt.say, prompt.gather,
        { text: view.error, language, draft: language !== 'en' });
    }
    const next: CallState = { ...state, language, sessionId: view.sessionId, step: 'question', field, tries: 0 };
    this.save(callId, next, 'active');
    return this.view(callId, next, 'active', before ? joinSay([before, prompt.say], language) : prompt.say, prompt.gather);
  }

  /** The rate limiter's key for a caller: a one-way hash, because the limiter stores its keys unencrypted. */
  private client(caller: string): string {
    return `phone:${createHash('sha256').update(caller.replace(/\D/g, '')).digest('hex').slice(0, 32)}`;
  }

  private async openSession(caller: string, language: LanguageCode, actionId: string) {
    const consent = consentTexts[language];
    return this.deps.turns().turn({ sessionId: null, language, exactText: '', field: null, sttLanguage: null, actionId,
      consent: { version: consent.version, language, accepted: true } }, { dataMode: this.deps.dataMode(), client: this.client(caller), recordedBy: null });
  }

  private async step(callId: string, caller: string, state: CallState, digits: string, speech: string, actionId: string): Promise<CallView> {
    const keyGather: Gather = { input: 'digits', maxDigits: 1, finishOnKey: null };
    if (state.step === 'language') {
      const language = LANGUAGE_KEYS[digits];
      if (!language) return this.retry(callId, state, line('welcome', 'en'), keyGather);
      const next: CallState = { ...state, language, step: 'consent', tries: 0 };
      this.save(callId, next, 'active');
      return this.view(callId, next, 'active', this.consentPrompt(language), keyGather);
    }
    if (state.step === 'consent') {
      if (digits === '2') return this.end(callId, state, line('declined', state.language));
      if (digits !== '1') return this.retry(callId, state, this.consentPrompt(state.language), keyGather);
      return this.afterTurn(callId, state, await this.openSession(caller, state.language, actionId));
    }
    if (state.step === 'question') {
      let answer = speech || digits;
      if (state.field === 'mobile' && digits === '*') {
        const mobile = callerMobile(caller);
        if (!mobile) return this.retry(callId, state, line('mobileKeys', state.language), gatherFor('mobile'), line('noCallerNumber', state.language));
        answer = mobile;
      }
      if (!answer) return this.retry(callId, state, line('speakAfter', state.language), state.field ? gatherFor(state.field) : { input: 'speech' });
      const view = await this.deps.turns().turn({ sessionId: state.sessionId, language: state.language, exactText: answer, field: state.field,
        sttLanguage: null, actionId }, { dataMode: this.deps.dataMode(), client: this.client(caller), recordedBy: null });
      return this.afterTurn(callId, state, view);
    }
    if (state.step === 'confirm') {
      if (digits === '2') return this.afterTurn(callId, { ...state, tries: 0 }, await this.openSession(caller, state.language, actionId));
      if (digits !== '1') return this.retry(callId, state, line('confirmKeys', state.language), keyGather);
      const registration = this.deps.registration();
      const receipt = registration.registerSession({ sessionId: state.sessionId!, actionId, syntheticAcknowledged: state.synthetic });
      const name = registration.get(receipt.encounterId)?.encounter.facts.find(fact => fact.kind === 'registration_name')?.value ?? 'Patient';
      const account = this.deps.auth().createPatientForVisit(receipt.encounterId, name);
      const mobile = registration.get(receipt.encounterId)?.encounter.facts.find(fact => fact.kind === 'registration_mobile')?.value ?? '';
      const sms = line('sms', state.language, { token: receipt.token, room: receipt.room, username: account.username, password: account.temporaryPassword ?? '' });
      return this.end(callId, state, line('done', state.language, { token: receipt.token.split('').join(' '), room: receipt.room }), {
        receipt: { encounterId: receipt.encounterId, token: receipt.token, department: receipt.department, room: receipt.room },
        sms: { to: mobile, text: sms.text, language: sms.language, draft: sms.draft, simulated: true },
      }, 'completed');
    }
    throw new PhoneRefusal(409, 'call_over', 'This call has ended.');
  }
}
