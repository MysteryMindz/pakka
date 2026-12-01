// Typed browser client for docs/api-contract-phase2.md (care plan, playback, teach-back, bridge).
import { ApiError, type LanguageCode } from './api';

export type CareKind = 'care_medicine' | 'care_test' | 'care_warning' | 'care_avoid' | 'care_followup';
export const careKinds: CareKind[] = ['care_medicine', 'care_test', 'care_warning', 'care_avoid', 'care_followup'];

export interface MedicineDetail {
  name: string;
  strength: string | null;
  form: string | null;
  dose: string | null;
  timesPerDay: number | null;
  /** Set only when a pattern like 1-0-1 was dictated; never inferred from "three times a day". */
  schedule: string | null;
  slots: { morning: boolean; afternoon: boolean; night: boolean } | null;
  food: 'before' | 'after' | 'with' | null;
  duration: { count: number; unit: 'day' | 'week' | 'month'; text: string } | null;
}
export interface TestDetail { name: string; when: string | null; }

export interface ProposedItem {
  factId: string;
  kind: CareKind;
  exactText: string;
  value: string;
  summary: string;
  /** Reasons this item cannot be published yet ("frequency", "duration", "unclear words: …"). */
  missing: string[];
  medicine?: MedicineDetail;
  test?: TestDetail;
}
export type GuardType = 'drug' | 'number' | 'frequency' | 'duration' | 'meal' | 'negation';
export interface DoseGuardEntry { id: string; factId: string; type: GuardType; text: string; start: number; end: number; }
export interface StructureResult {
  extractor: 'claude' | 'groq' | 'sarvam' | 'rules';
  items: ProposedItem[];
  unparsed: { exactText: string; reason: string }[];
  doseGuard: DoseGuardEntry[];
}

export type OutputStatus = 'not_created' | 'current' | 'stale';
export interface PlanItem extends Omit<ProposedItem, 'value'> { status: 'proposed' | 'confirmed'; revision: number; }
export interface PlaybackLine {
  factId: string; kind: CareKind; text: string; spokenText: string; verbatim: string[];
  /** Requested from the backend for patient medicine cards (slots, food, duration); optional until it lands. */
  medicine?: MedicineDetail;
  /** Draft sentence in the patient's language (synthetic demo only; not reviewed by a clinician). */
  draft?: { language: LanguageCode; text: string };
}
export type TeachSlot = 'medicine' | 'strength' | 'dose' | 'frequency' | 'food' | 'duration';
export interface CarePlanView {
  revision: number;
  items: PlanItem[];
  allConfirmed: boolean;
  /** Everything stopping publish (unconfirmed items and items with `missing`). Publish only when empty. */
  blockers: string[];
  playback: {
    status: OutputStatus;
    sourceRevision: number | null;
    requestedLanguage: LanguageCode;
    language: LanguageCode;
    languageStatus: 'reviewed' | 'awaiting_review';
    notice: string | null;
    lines: PlaybackLine[];
  };
  teachback: {
    status: 'none' | 'current' | 'stale';
    attempt: { exactText: string; language: LanguageCode; at: string } | null;
    result: 'details_repeated' | 'difference' | 'review_required' | null;
    resultText: string | null;
    perMedicine: { factId: string; name: string; repeated: TeachSlot[]; different: TeachSlot[]; missing: TeachSlot[] }[];
  };
  guide: { status: OutputStatus };
}

export interface BridgeTurn {
  id: string;
  speaker: 'doctor' | 'patient';
  language: LanguageCode;
  exactText: string;
  translation: { language: LanguageCode; text: string | null; method: 'ai' | 'none'; status: 'proposed' | 'approved' | 'shown' | 'withheld'; draft: boolean };
  clinical: boolean;
  at: string;
}

export type CareCommand =
  | { type: 'propose'; factId: string; kind: string; value: string; source: { kind: 'staff_turn' | 'patient_turn'; id: string; exactText: string } }
  | { type: 'correct'; factId: string; value: string; source: { kind: 'staff_turn' | 'patient_turn'; id: string; exactText: string } }
  | { type: 'confirm'; factId: string }
  | { type: 'withdraw'; factId: string };

async function json<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  return body;
}
const visit = (id: string) => `/api/visits/${encodeURIComponent(id)}`;
const post = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** `language` is the dictation language (en, hi, ta): Hindi and Tamil notes keep the doctor's words as said (P2). */
export async function structureNotes(visitId: string, notesText: string, language: LanguageCode = 'en'): Promise<StructureResult> {
  return json<StructureResult>(await post(`${visit(visitId)}/care-plan/structure`, { actorRole: 'doctor', notesText, language }));
}

export async function getCarePlan(visitId: string, lang: LanguageCode, view: 'doctor' | 'patient'): Promise<CarePlanView> {
  return json<CarePlanView>(await fetch(`${visit(visitId)}/care-plan?lang=${encodeURIComponent(lang)}&view=${view}`, { cache: 'no-store' }));
}

/** One command on the existing commands endpoint. Returns the visit revision after it. */
export async function sendCommand(visitId: string, expectedRevision: number, actorRole: 'doctor' | 'patient', command: CareCommand): Promise<number> {
  const result = await json<{ encounter: { revision: number } }>(await post(`${visit(visitId)}/commands`, {
    encounterId: visitId, expectedRevision, actionId: crypto.randomUUID(), actorRole, command: { ...command, actorRole },
  }));
  return result.encounter.revision;
}

export async function publishPlayback(visitId: string, expectedRevision: number): Promise<void> {
  await json(await post(`${visit(visitId)}/playback`, { expectedRevision, actionId: crypto.randomUUID(), actorRole: 'doctor' }));
}

/** The doctor view has every turn; the patient view (always used for a signed-in patient) only what they may see. */
export async function listBridge(visitId: string, view: 'doctor' | 'patient'): Promise<BridgeTurn[]> {
  return (await json<{ turns: BridgeTurn[] }>(await fetch(`${visit(visitId)}/bridge?view=${view}`, { cache: 'no-store' }))).turns;
}

export async function sendBridge(visitId: string, speaker: 'doctor' | 'patient', language: LanguageCode, exactText: string): Promise<BridgeTurn> {
  return json<BridgeTurn>(await post(`${visit(visitId)}/bridge`, { speaker, language, exactText, actionId: crypto.randomUUID() }));
}

export async function approveBridge(visitId: string, turnId: string): Promise<BridgeTurn> {
  return json<BridgeTurn>(await post(`${visit(visitId)}/bridge/${encodeURIComponent(turnId)}/approve`, { actorRole: 'doctor', actionId: crypto.randomUUID() }));
}

/** English defaults for the Phase 2 patient-screen keys (contract P8), used until a pack has them. */
export const careUiDefaults: Record<string, string> = {
  carePlanTitle: 'Your care plan', medicines: 'Medicines', tests: 'Tests', warnings: 'Come back if', avoid: 'Avoid',
  followUp: 'Next visit', morning: 'Morning', afternoon: 'Afternoon', night: 'Night', beforeFood: 'Before food',
  afterFood: 'After food', withFood: 'With food', listen: 'Listen',
  repeatBack: 'Tell us in your own words how you will take these medicines', repeatBackSend: 'Check my words',
  askQuestion: 'Ask a question', talkingWithDoctor: 'Talking with the doctor',
  waitingForDoctor: 'Your doctor has not shared the care plan yet.',
  planChanged: 'The doctor changed the plan. Please wait for the new version.',
  awaitingReview: 'Medicine instructions are shown in {language} for now.',
};

// Hospital guide (docs/api-contract-guide.md, B4): the next steps of today's visit from the published plan.
export interface Localized { text: string; language: LanguageCode; draft: boolean; }
export interface GuideRoom { roomId: string; name: Localized; floor: string; directions: Localized; }
export interface GuideStep {
  id: string;
  kind: 'test' | 'pharmacy' | 'followup';
  service: 'lab' | 'xray' | 'scan' | 'ecg' | 'pharmacy' | null;
  instruction: Localized;
  tests?: { name: string; when: string | null }[];
  doctorWords?: string[];
  room: GuideRoom | null;
  done: boolean;
  doneAt: string | null;
}
export interface Guide {
  status: 'ready' | 'not_published' | 'stale';
  planRevision: number | null;
  fictional: boolean;
  language: LanguageCode;
  steps: GuideStep[];
  current: string | null;
  complete: boolean;
  message: Localized | null;
}
export interface GuideReply { intent: 'where_now' | 'done' | 'danger' | 'unknown'; reply: Localized; doneStep: string | null; alertId: string | null; guide: Guide; }

/** A 409 "plan_changed" carries the new guide: show it instead of the old one. */
export class GuideChanged extends ApiError { constructor(public guide: Guide) { super(409, 'The plan changed.'); } }

async function guideCall<T>(response: Response): Promise<T> {
  const body = await response.json().catch(() => ({})) as T & { error?: string; reason?: string; guide?: Guide };
  if (response.status === 409 && body.reason === 'plan_changed' && body.guide) throw new GuideChanged(body.guide);
  if (!response.ok) throw new ApiError(response.status, body.error ?? `Request failed (${response.status})`);
  return body;
}

export async function getGuide(visitId: string, lang: LanguageCode): Promise<Guide> {
  return guideCall<Guide>(await fetch(`${visit(visitId)}/guide?lang=${encodeURIComponent(lang)}`, { cache: 'no-store' }));
}
export async function markStepDone(visitId: string, stepId: string, planRevision: number): Promise<Guide> {
  return guideCall<Guide>(await post(`${visit(visitId)}/guide/steps/${encodeURIComponent(stepId)}/done`, { planRevision, actionId: crypto.randomUUID() }));
}
export async function sayToGuide(visitId: string, exactText: string, language: LanguageCode, planRevision: number | null): Promise<GuideReply> {
  return guideCall<GuideReply>(await post(`${visit(visitId)}/guide/say`, { exactText, language, planRevision, actionId: crypto.randomUUID() }));
}
