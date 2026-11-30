// One registration turn, as pure functions. The server owns the form: it decides the language,
// stops on danger phrases, and accepts an AI proposal only when the patient's own words back it.
import { decideLanguage, findDangerPhrase } from './language';
import { packFor } from './language-packs';
import type { LanguageCode } from './languages';
import {
  nextQuestion, parseField, registrationFields, registrationReadback, registrationSpokenReadback,
  type RegistrationDraft, type RegistrationField, type SpokenField,
} from './registration';
import { asciiDigits, normalizeText } from './text';

export interface RegistrationSessionState {
  language: LanguageCode;
  draft: RegistrationDraft;
}

export interface TurnRequest {
  /** Language currently selected on screen. */
  language: LanguageCode;
  exactText: string;
  /** Set only to correct one field. */
  field: RegistrationField | null;
  sttLanguage: LanguageCode | null;
}

/** AI-extracted proposal (same shape as the adapter's FieldProposal). */
export interface ProposedField { field: RegistrationField; value: string; sourceWords: string; }

export type TurnStop = 'empty' | 'danger' | 'language_request' | 'blocked';

export interface PreparedTurn {
  state: RegistrationSessionState;
  switched: boolean;
  /** When set, no field extraction happens this turn. */
  stop: TurnStop | null;
  /** Language the sentence was spoken in (recorded on each field). */
  spoken: LanguageCode;
  /** The field being asked (or corrected). */
  target: RegistrationField | null;
  /** Fields extraction may fill: only `field` for a correction, else every empty field. */
  allowed: RegistrationField[];
}

export interface TurnOutcome {
  state: RegistrationSessionState;
  switched: boolean;
  filledThisTurn: RegistrationField[];
  error: string | null;
  danger: boolean;
  /** Which AI provider proposed fields this turn, or rules. */
  extractor: 'claude' | 'groq' | 'sarvam' | 'rules';
}

export function newSessionState(language: LanguageCode): RegistrationSessionState {
  return { language, draft: { fields: {}, error: null, warning: null } };
}

function missingFields(draft: RegistrationDraft): RegistrationField[] {
  return registrationFields.filter(field => !draft.fields[field]);
}

/** Step 1: language, danger phrase and what may be filled. Runs before any AI call. */
export function prepareTurn(current: RegistrationSessionState, request: TurnRequest): PreparedTurn {
  // An on-screen language choice always wins over the stored session language.
  let state: RegistrationSessionState = { ...current, language: request.language };
  const text = request.exactText.trim();
  const correcting = request.field;
  const base = { switched: false, spoken: state.language, target: correcting ?? nextQuestion(state.draft) };

  // Empty text opens a session, or (with a language picked on screen) re-asks in that language.
  if (!text) return { ...base, state, switched: request.language !== current.language, stop: 'empty', allowed: [] };

  if (findDangerPhrase(text)) {
    const pack = packFor(state.language);
    state = { ...state, draft: { ...state.draft, error: null, warning: pack.emergencyMessage } };
    return { ...base, state, stop: 'danger', allowed: [] };
  }

  const decision = decideLanguage(state.language, text, request.sttLanguage);
  state = { ...state, language: decision.language };
  const prepared = { state, switched: decision.switched, spoken: decision.spoken, target: base.target };
  if (decision.requestOnly) return { ...prepared, stop: 'language_request', allowed: [] };

  // After a danger warning the form stays stopped; only a correction may continue it.
  if (state.draft.warning && !correcting) return { ...prepared, stop: 'blocked', allowed: [] };
  if (state.draft.warning && correcting) state.draft = { ...state.draft, warning: null };

  return { ...prepared, stop: null, allowed: correcting ? [correcting] : missingFields(state.draft) };
}

const freeTextFields: RegistrationField[] = ['name', 'location', 'problem'];

/**
 * An AI proposal is accepted only when the patient's own words support it:
 * the source words must be in the sentence, free text must be copied from it, and a number
 * or choice must parse back to the same value from those words.
 */
function corroborated(proposal: ProposedField, exactText: string, spoken: LanguageCode): string | null {
  const sentence = normalizeText(exactText);
  const source = normalizeText(proposal.sourceWords);
  if (!source || !sentence.includes(source)) return null;
  const packs = [packFor(spoken), packFor('en')];
  if (freeTextFields.includes(proposal.field)) {
    if (!sentence.includes(normalizeText(proposal.value))) return null;
    return parseField(proposal.field, proposal.value, packs[0]).value ?? null;
  }
  const canonical = parseField(proposal.field, proposal.value, packFor('en')).value;
  if (!canonical) return null;
  if (packs.some(pack => parseField(proposal.field, proposal.sourceWords, pack).value === canonical)) return canonical;
  // Digits the speech recogniser wrote ("45", "3 दिन") back the value even when words are unknown.
  const sourceDigits = asciiDigits(proposal.sourceWords).replace(/\D+/g, ' ').trim().split(' ');
  if (proposal.field === 'mobile') return sourceDigits.join('') === canonical ? canonical : null;
  if (proposal.field === 'age' && sourceDigits.length === 1 && sourceDigits[0] === canonical) return canonical;
  return null;
}

/** Step 2: fills fields from AI proposals (when given) or from the rule parser for the asked field. */
export function completeTurn(prepared: PreparedTurn, request: TurnRequest, proposals: ProposedField[] | null,
  provider: 'claude' | 'groq' | 'sarvam' = 'claude'): TurnOutcome {
  const { state, switched, spoken, target, allowed } = prepared;
  const extractor: TurnOutcome['extractor'] = proposals ? provider : 'rules';
  const finish = (next: RegistrationSessionState, filled: RegistrationField[], error: string | null): TurnOutcome =>
    ({ state: next, switched, filledThisTurn: filled, error, danger: prepared.stop === 'danger', extractor });

  if (prepared.stop) return finish(state, [], null);

  const pack = packFor(state.language);
  const fields: Partial<Record<RegistrationField, SpokenField>> = { ...state.draft.fields };
  const filled: RegistrationField[] = [];
  const record = (field: RegistrationField, value: string) => {
    fields[field] = { value, exactText: request.exactText, language: spoken };
    filled.push(field);
  };

  for (const proposal of proposals ?? []) {
    if (!allowed.includes(proposal.field) || filled.includes(proposal.field)) continue;
    const value = corroborated(proposal, request.exactText, spoken);
    if (value) record(proposal.field, value);
  }

  let error: string | null = null;
  if (target && allowed.includes(target) && !filled.includes(target) && filled.length === 0) {
    const parsed = parseField(target, request.exactText, packFor(spoken));
    if (parsed.value) record(target, parsed.value);
    else error = pack.errors[target] ?? pack.errors.generic;
  }

  return finish({ ...state, draft: { fields, error, warning: null } }, filled, error);
}

// ---- Response view (docs/api-contract.md §6) ------------------------------------------------

export interface FieldView { value: string; display: string; exactText: string; language: LanguageCode; }

export interface TurnView {
  sessionId: string;
  language: LanguageCode;
  switched: boolean;
  fields: Partial<Record<RegistrationField, FieldView>>;
  filledThisTurn: RegistrationField[];
  nextQuestion: { field: RegistrationField; text: string } | null;
  error: string | null;
  warning: { message: string; alertId: string | null } | null;
  readback: { text: string; spokenText: string } | null;
  extractor: 'claude' | 'groq' | 'sarvam' | 'rules';
}

function displayValue(field: RegistrationField, value: string, language: LanguageCode): string {
  const pack = packFor(language);
  if (field === 'sex' && (value === 'male' || value === 'female' || value === 'other')) return pack.words.sexLabels[value];
  if (field === 'duration' && language !== 'en') {
    const match = /^(\d+) (day|week|month|year)s?$/.exec(value);
    if (match) return `${match[1]} ${pack.words.durationLabels[match[2] as 'day' | 'week' | 'month' | 'year']}`;
  }
  return value;
}

export function turnView(sessionId: string, outcome: TurnOutcome, alertId: string | null = null): TurnView {
  const { state } = outcome;
  const pack = packFor(state.language);
  const fields: TurnView['fields'] = {};
  for (const field of registrationFields) {
    const item = state.draft.fields[field];
    if (item) fields[field] = { value: item.value, display: displayValue(field, item.value, state.language),
      exactText: item.exactText, language: item.language ?? state.language };
  }
  const next = nextQuestion(state.draft);
  const readback = registrationReadback(state.draft, pack);
  return {
    sessionId,
    language: state.language,
    switched: outcome.switched,
    fields,
    filledThisTurn: outcome.filledThisTurn,
    nextQuestion: next ? { field: next, text: pack.questions[next] } : null,
    error: outcome.error,
    warning: state.draft.warning ? { message: pack.emergencyMessage, alertId } : null,
    readback: readback ? { text: readback, spokenText: registrationSpokenReadback(state.draft, pack)! } : null,
    extractor: outcome.extractor,
  };
}
