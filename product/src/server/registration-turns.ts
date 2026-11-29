import { createHash } from 'node:crypto';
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
  if (!input.exactText.trim() && sessionId !== null) throw new Error('Say or type an answer first');
  const field = input.field ?? null;
  if (field !== null && !isRegistrationField(field)) throw new Error('Unknown field');
  const sttLanguage = input.sttLanguage ?? null;
  if (sttLanguage !== null && !isLanguageCode(sttLanguage)) throw new Error('Unsupported sttLanguage');
  if (typeof input.actionId !== 'string' || !/^[A-Za-z0-9-]{8,100}$/.test(input.actionId)) throw new Error('Valid action ID required');
  return { sessionId, language: input.language, exactText: input.exactText, field, sttLanguage, actionId: input.actionId };
}

export class RegistrationTurns {
  constructor(private readonly service: RegistrationService, private readonly ai: AiProvider | null) {}

  async turn(input: TurnInput): Promise<TurnView> {
    const fingerprint = createHash('sha256')
      .update(JSON.stringify([input.sessionId, input.language, input.exactText, input.field, input.sttLanguage])).digest('hex');
    const replay = this.service.findTurn(input.actionId, fingerprint);
    if (replay) return replay as TurnView;

    const session = input.sessionId === null
      ? this.service.createSession(newSessionState(input.language))
      : this.service.getSession(input.sessionId);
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

    const outcome = completeTurn(prepared, request, proposals);
    const view = turnView(session.id, outcome, alertId);
    this.service.saveTurn({ sessionId: session.id, expectedRevision: session.revision, actionId: input.actionId,
      fingerprint, state: outcome.state, result: view });
    return view;
  }
}
