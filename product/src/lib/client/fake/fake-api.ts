// In-browser stand-in for the Phase 1 API (NEXT_PUBLIC_FAKE_API=1), used until the backend's
// /api/registration/turn lands. Deliberately small: a few patterns per language, enough to exercise every
// screen state (multi-field fill, switch, error, danger, read-back, correction). The real rules live on the server.
// It still calls the existing /api/safety-alerts and the old `{ answers }` form of /api/registration,
// so the nurse inbox and token pages work end to end.
import { ApiError, fieldKeys, fill, type AppConfig, type FieldKey, type I18nPack, type LanguagesResponse, type RegisterRequest, type RegistrationReceipt, type TurnRequest, type TurnResponse } from '../api';
import { config, languages, packs, type FakePack } from './fixtures';

type Sex = 'male' | 'female' | 'other';
type Unit = 'day' | 'week' | 'month' | 'year';
interface Stored { value: string; exactText: string; language: string; sex?: Sex; count?: number; unit?: Unit; }
interface Session {
  id: string;
  language: string;
  fields: Partial<Record<FieldKey, Stored>>;
  warning: { message: string; alertId: string | null } | null;
}

const sessions = new Map<string, Session>();
const turnsByAction = new Map<string, TurnResponse>();
const englishUnits: Record<Unit, string> = { day: 'days', week: 'weeks', month: 'months', year: 'years' };
const allPacks = () => Object.values(packs);
const packFor = (code: string): FakePack => packs[code] ?? packs.en;
const clone = <T,>(value: T): T => JSON.parse(JSON.stringify(value)) as T;
const pause = () => new Promise(resolve => setTimeout(resolve, 120));

export async function getConfig(): Promise<AppConfig> { await pause(); return clone(config); }
export async function getLanguages(): Promise<LanguagesResponse> { await pause(); return clone(languages); }
export async function getI18n(code: string): Promise<I18nPack> {
  await pause();
  const pack = packs[code];
  if (!pack) throw new ApiError(404, 'Unknown language');
  return { code, status: 'draft', ui: { ...pack.ui } };
}

const normal = (text: string) => text.toLowerCase().replace(/[.,!?।;:"“”]/g, ' ').replace(/\s+/g, ' ').trim();
const tokens = (text: string) => normal(text).split(' ').filter(Boolean);

function detect(text: string): string | null {
  const count = (pattern: RegExp) => (text.match(pattern) ?? []).length;
  const hi = count(/[ऀ-ॿ]/g), ta = count(/[஀-௿]/g), latin = count(/[a-z]/gi);
  if (hi > ta && hi > latin) return 'hi';
  if (ta > hi && ta > latin) return 'ta';
  if (latin > 0 && tokens(text).some(word => ['i', 'my', 'am', 'is', 'have', 'the', 'and', 'for', 'from', 'since'].includes(word))) return 'en';
  return null;
}

function explicitRequest(text: string): string | null {
  const said = normal(text);
  if (tokens(text).length > 6) return null;
  for (const [code, pack] of Object.entries(packs)) {
    for (const phrase of pack.switchPhrases) {
      const p = normal(phrase);
      if (said === p || (p.includes(' ') && ` ${said} `.includes(` ${p} `))) return code;
    }
  }
  return null;
}

const hasDanger = (text: string) => allPacks().some(pack => pack.danger.some(phrase => normal(text).includes(normal(phrase))));

function findSex(text: string, wholeAnswer: boolean): Sex | null {
  const words = tokens(text);
  for (const pack of allPacks()) {
    for (const sex of ['male', 'female', 'other'] as Sex[]) {
      if (pack.sex[sex].some(word => words.includes(word.toLowerCase()) && (wholeAnswer || word.length > 1))) return sex;
    }
  }
  return null;
}

function findDuration(text: string): { count: number; unit: Unit; match: string } | null {
  for (const pack of allPacks()) {
    for (const unit of ['day', 'week', 'month', 'year'] as Unit[]) {
      for (const word of pack.units[unit]) {
        const match = text.match(new RegExp(`(\\d{1,3})\\s*${word}(?![\\p{L}\\p{M}])`, 'iu'));
        if (match && Number(match[1]) > 0) return { count: Number(match[1]), unit, match: match[0] };
      }
    }
  }
  return null;
}

const findMobile = (text: string) => text.match(/(?<!\d)(\d(?:[\s-]?\d){9})(?!\d)/)?.[1].replace(/\D/g, '') ?? null;

function findProblem(text: string, duration: string | null): string | null {
  const words = allPacks().flatMap(pack => pack.problemWords);
  const segment = text.split(/[,;।.]/).find(part => words.some(word => part.toLowerCase().includes(word)));
  if (!segment) return null;
  let value = segment;
  if (duration) value = value.replace(duration, '');
  value = value.replace(/\b(?:for|since)\s*$/i, '').replace(/\s+से\s*$/u, '').replace(/\s+/g, ' ').trim();
  return value.length >= 3 ? value : null;
}

/** Parses the whole sentence as the answer to one field (the current question, or a correction). */
function parseDirect(field: FieldKey, text: string): Omit<Stored, 'exactText' | 'language'> | null {
  const clean = text.trim();
  if (field === 'name') {
    const prefixed = allPacks().flatMap(pack => pack.namePatterns).map(pattern => clean.match(pattern)?.[1]).find(Boolean);
    const value = (prefixed ?? clean).trim();
    return /^[\p{L}\p{M} .'-]{3,80}$/u.test(value) ? { value } : null;
  }
  if (field === 'age') {
    const match = clean.match(/^\D*?(\d{1,3})\D*$/);
    const age = match ? Number(match[1]) : NaN;
    return age >= 0 && age <= 120 ? { value: String(age) } : null;
  }
  if (field === 'sex') { const sex = findSex(clean, true); return sex ? { value: sex, sex } : null; }
  if (field === 'mobile') return /^[\d\s-]+$/.test(clean) && clean.replace(/\D/g, '').length === 10 ? { value: clean.replace(/\D/g, '') } : null;
  if (field === 'duration') { const d = findDuration(clean); return d ? { value: '', count: d.count, unit: d.unit } : null; }
  return clean.length >= 3 && clean.length <= 200 ? { value: clean } : null;
}

/** Finds every field a sentence mentions ("My name is X, I am 45, fever for 3 days"). */
function extractAll(text: string): Partial<Record<FieldKey, Omit<Stored, 'exactText' | 'language'>>> {
  const found: Partial<Record<FieldKey, Omit<Stored, 'exactText' | 'language'>>> = {};
  for (const pack of allPacks()) {
    const name = pack.namePatterns.map(pattern => text.match(pattern)?.[1]?.trim()).find(Boolean);
    if (name && !found.name && /^[\p{L}\p{M} .'-]{3,80}$/u.test(name)) found.name = { value: name };
    const age = pack.agePatterns.map(pattern => text.match(pattern)?.[1]).find(Boolean);
    if (age && !found.age && Number(age) <= 120) found.age = { value: String(Number(age)) };
    const location = pack.locationPatterns.map(pattern => text.match(pattern)?.[1]?.trim()).find(Boolean);
    if (location && !found.location) found.location = { value: location };
  }
  const mobile = findMobile(text);
  if (mobile) found.mobile = { value: mobile };
  let duration = findDuration(text);
  if (duration && found.age && duration.unit === 'year' && String(duration.count) === found.age.value) duration = null; // "45 years old"
  if (duration) found.duration = { value: '', count: duration.count, unit: duration.unit };
  const sex = findSex(text, false);
  if (sex) found.sex = { value: sex, sex };
  const problem = findProblem(text, duration?.match ?? null);
  if (problem) found.problem = { value: problem };
  return found;
}

function display(stored: Stored, field: FieldKey, language: string): string {
  const pack = packFor(language);
  if (field === 'sex' && stored.sex) return pack.sexLabels[stored.sex];
  if (field === 'duration' && stored.unit) return `${stored.count} ${pack.unitLabels[stored.unit]}`;
  return stored.value;
}

function respond(session: Session, switched: boolean, filledThisTurn: FieldKey[], error: string | null): TurnResponse {
  const pack = packFor(session.language);
  const fields: TurnResponse['fields'] = {};
  for (const field of fieldKeys) {
    const stored = session.fields[field];
    if (stored) fields[field] = { value: stored.sex ?? (stored.unit ? `${stored.count} ${englishUnits[stored.unit]}` : stored.value),
      display: display(stored, field, session.language), exactText: stored.exactText, language: stored.language };
  }
  const missing = fieldKeys.find(field => !session.fields[field]) ?? null;
  let readback: TurnResponse['readback'] = null;
  if (!missing && !session.warning) {
    const values = Object.fromEntries(fieldKeys.map(field => [field, fields[field]!.display]));
    const text = fill(pack.readbackTemplate, values);
    const mobile = fields.mobile!.value;
    readback = { text, spokenText: text.replace(mobile, mobile.split('').join(' ')) };
  }
  return {
    sessionId: session.id, language: session.language, switched, fields, filledThisTurn, error,
    nextQuestion: missing && !session.warning ? { field: missing, text: pack.questions[missing] } : null,
    warning: session.warning, readback, extractor: 'rules',
  };
}

async function createAlert(exactText: string): Promise<string | null> {
  try {
    const response = await fetch('/api/safety-alerts', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ exactText, actionId: crypto.randomUUID(), syntheticAcknowledged: true }) });
    if (!response.ok) return null;
    const body = await response.json() as { id?: string; alertId?: string };
    return body.id ?? body.alertId ?? null;
  } catch { return null; }
}

export async function registrationTurn(request: TurnRequest): Promise<TurnResponse> {
  await pause();
  const cached = turnsByAction.get(request.actionId);
  if (cached) return clone(cached);
  if (!packs[request.language]) throw new ApiError(422, 'Unknown language');
  const text = request.exactText.trim();
  if (text.length > 300) throw new ApiError(422, 'exactText must be 1–300 characters');

  let session = request.sessionId ? sessions.get(request.sessionId) : undefined;
  if (request.sessionId && !session) throw new ApiError(404, 'Unknown or expired session');
  if (!session) {
    if (text) throw new ApiError(422, 'Open a session with empty text first');
    session = { id: crypto.randomUUID(), language: request.language, fields: {}, warning: null };
    sessions.set(session.id, session);
    return remember(request, respond(session, false, [], null));
  }
  if (!text) {
    const switched = session.language !== request.language;
    session.language = request.language;
    return remember(request, respond(session, switched, [], null));
  }

  const before = session.language;
  session.language = request.language;
  const explicit = explicitRequest(text);
  if (explicit) {
    session.language = explicit;
    return remember(request, respond(session, explicit !== before, [], null));
  }
  const detected = detect(text);
  if (detected && detected !== session.language && tokens(text).length >= 3) session.language = detected;
  const switched = session.language !== before;

  if (hasDanger(text)) {
    session.warning = { message: packFor(session.language).emergencyMessage, alertId: await createAlert(text) };
    return remember(request, respond(session, switched, [], null));
  }

  const current = request.field ?? fieldKeys.find(field => !session.fields[field]) ?? null;
  let found: Partial<Record<FieldKey, Omit<Stored, 'exactText' | 'language'>>> = {};
  if (request.field) {
    const parsed = parseDirect(request.field, text);
    if (parsed) found[request.field] = parsed;
  } else {
    // Several fields in one sentence win; otherwise the sentence answers the current question
    // ("45 years" to the age question is an age, not a duration).
    found = extractAll(text);
    const direct = current ? parseDirect(current, text) : null;
    if (current && direct && Object.keys(found).length <= 1 && !found[current]) found = { [current]: direct };
  }
  const filled = fieldKeys.filter(field => found[field]);
  if (!filled.length) {
    const pack = packFor(session.language);
    return remember(request, respond(session, switched, [], current ? pack.errors[current] : pack.errors.generic));
  }
  for (const field of filled) session.fields[field] = { ...found[field]!, exactText: request.exactText, language: session.language };
  if (request.field === 'problem') session.warning = null;
  return remember(request, respond(session, switched, filled, null));
}

function remember(request: TurnRequest, response: TurnResponse): TurnResponse {
  turnsByAction.set(request.actionId, clone(response));
  return response;
}

export async function register(request: RegisterRequest): Promise<RegistrationReceipt> {
  const session = sessions.get(request.sessionId);
  if (!session) throw new ApiError(404, 'Unknown or expired session');
  if (session.warning || fieldKeys.some(field => !session.fields[field])) throw new ApiError(422, 'Registration is not complete');
  if (request.syntheticAcknowledged !== true) throw new ApiError(422, 'Synthetic demonstration only');
  const f = session.fields as Record<FieldKey, Stored>;
  const answers = {
    name: f.name.value, age: f.age.value, sex: f.sex.sex ?? f.sex.value, mobile: f.mobile.value,
    location: f.location.value, problem: f.problem.value, duration: `${f.duration.count} ${englishUnits[f.duration.unit!]}`,
  };
  const response = await fetch('/api/registration', { method: 'POST', headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ answers, actionId: request.actionId, syntheticAcknowledged: true }) });
  const body = await response.json().catch(() => ({})) as RegistrationReceipt & { error?: string };
  if (!response.ok) throw new ApiError(response.status, body.error ?? 'Registration failed');
  return { ...body, language: session.language };
}
