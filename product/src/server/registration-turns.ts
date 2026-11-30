import { createHash } from 'node:crypto';
import { checkConsent } from '../domain/consent';
import { parseAssistance, type Assistance } from '../domain/intake';
import { isLanguageCode, type LanguageCode } from '../domain/languages';
import { isRegistrationField, type RegistrationField } from '../domain/registration';
import { completeTurn, newSessionState, prepareTurn, turnView, type TurnView } from '../domain/registration-turn';
import type { AiProvider } from './adapters/ai/types';
import { SessionNotFound, type RegistrationService } from './registration-service';

export interface TurnInput {
  sessionId: string | null;
  language: LanguageCode;
  exactText: string;
  field: RegistrationField | null;
  sttLanguage: LanguageCode | null;
  actionId: string;
  /** Required on the opening turn (no sessionId): the patient's accepted consent (A7). */
  consent?: unknown;
  /** Opening turn only: who answers and consents, when not the patient (docs/api-contract-intake.md). */
  assistance?: Assistance;
}

export interface TurnContext {
  dataMode: 'synthetic' | 'real';
  /** Device key for the public kiosk rate limit. */
  client: string;
  /** The signed-in desk user, for staff-assisted registration. */
  recordedBy?: { id: string; name: string; role?: string } | null;
}

export class RegistrationRateLimited extends Error {
  constructor(readonly retryAfterSeconds: number) { super('Too many registrations from this device. Please ask at the desk.'); this.name = 'RegistrationRateLimited'; }
}

/** Validates the untrusted JSON body of POST /api/registration/turn. */
export function parseTurnInput(body: unknown): TurnInput {
  if (!body || typeof body !== 'object' || Array.isArray(body)) throw new Error('Invalid turn request');
  const input = body as Record<string, unknown>;
  const sessionId = input.sessionId ?? null;
  if (sessionId !== null && typeof sessionId !== 'string') throw new Error('Invalid sessionId');
  if (!isLanguageCode(input.language)) throw new Error('Unsupported language');
  if (typeof input.exactText !== 'string' || input.exactText.length > 300 || /[\u0000-\u0008\u000b-\u001f]/.test(input.exactText)) {
    throw new Error('exactText must be text of at most 300 characters');
  }
  const field = input.field ?? null;
  if (field !== null && !isRegistrationField(field)) throw new Error('Unknown field');
  const sttLanguage = input.sttLanguage ?? null;
  if (sttLanguage !== null && !isLanguageCode(sttLanguage)) throw new Error('Unsupported sttLanguage');
  if (typeof input.actionId !== 'string' || !/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
  if (sessionId !== null && input.assistance !== undefined) throw new Error('assistance is given on the opening turn only');
  const assistance = parseAssistance(input.assistance);
  return { sessionId, language: input.language, exactText: input.exactText, field, sttLanguage, actionId: input.actionId, consent: input.consent, assistance };
}

export class RegistrationTurns {
  constructor(private readonly service: RegistrationService, private readonly ai: AiProvider | null) {}

  async turn(input: TurnInput, context: TurnContext = { dataMode: 'synthetic', client: 'local' }): Promise<TurnView> {
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([input.sessionId, input.language, input.exactText, input.field, input.sttLanguage])).digest('hex');
    const replay = this.service.findTurn(input.actionId, fingerprint);
    if (replay) return replay as TurnView;

    let session;
    if (input.sessionId === null) {
      // No session, and nothing saved, without consent to the current text (A7).
      const consent = checkConsent(input.consent, context.dataMode);
      if (!context.recordedBy) {
        const wait = this.service.takeRegistrationSlot(context.client);
        if (wait !== null) throw new RegistrationRateLimited(wait);
      }
      session = this.service.createSession(newSessionState(input.language));
      this.service.recordConsent({ sessionId: session.id, version: consent.version, language: consent.language, recordedBy: context.recordedBy ?? null,
        assistance: input.assistance });
    } else {
      session = this.service.getSession(input.sessionId);
    }
    if (!session) throw new SessionNotFound();

    const request = { language: input.language, exactText: input.exactText, field: input.field, sttLanguage: input.sttLanguage };
    const prepared = prepareTurn(session.state, request);

    let alertId: string | null = null;
    if (prepared.stop === 'danger') {
      alertId = this.service.createSafetyAlert({ exactText: input.exactText.trim(), actionId: input.actionId }).id;
    }

    const proposals = prepared.stop === null && this.ai
      ? await this.ai.extractFields({
        exactText: input.exactText.trim(),
        language: prepared.spoken,
        askedField: prepared.target,
        onlyField: input.field,
        missingFields: prepared.allowed,
      })
      : null;

    const outcome = completeTurn(prepared, request, proposals, this.ai?.name ?? 'claude');
    const view = turnView(session.id, outcome, alertId);
    this.service.saveTurn({ sessionId: session.id, expectedRevision: session.revision, actionId: input.actionId,
      fingerprint, state: outcome.state, result: view });
    return view;
  }
}
