import { resolve } from 'node:path';
import { createHash } from 'node:crypto';
import { applyFactCommand, type ActorRole, type FactCommand } from '../domain/commands';
import { currentFact } from '../domain/commands';
import { readInstruction } from '../domain/instructions';
import { answerCareQuestion } from '../domain/care-questions';
import { canonicalImplantSize, demoAngioplastyRule, evaluateClaim } from '../domain/claims';
import { buildClaimPackPdf } from './exports';
import { defaultDatabasePath } from './auth-store';
import { currentCarePlan, isCareKind, planBlockers } from '../domain/care-plan';
import { carePlanView, playbackLanguage, structureView, type StructureView } from '../domain/care-plan-view';
import { answerPlanQuestion } from '../domain/care-plan-questions';
import { isLanguageCode, type LanguageCode } from '../domain/languages';
import { dataMode } from './config';
import { isVisitIdForMode } from './visit-ids';
import type { Encounter, OutputKind } from '../domain/model';
import { RevisionConflict, VisitStore, type CareQuestion, type VisitSnapshot } from './store';

export { RevisionConflict };

export interface CommandEnvelope {
  encounterId: string;
  expectedRevision: number;
  actionId: string;
  actorRole: ActorRole;
  command: FactCommand;
}

export interface CommandResult {
  encounter: Encounter;
  invalidated: OutputKind[];
  eventId: string;
}

interface AttachmentAction { encounterId: string; expectedRevision: number; actionId: string; actorRole: ActorRole; id: string; }
export interface UploadAttachmentInput extends AttachmentAction { name: string; mime: string; bytes: Uint8Array; }
export interface ReviewAttachmentInput extends AttachmentAction { reviewedValue: string; reviewer: string; }
export interface AcknowledgeInput { encounterId: string; expectedRevision: number; actionId: string; actorRole: ActorRole; typedName: string; registration: string; }
/**
 * `language` is the language of `answer`. Clinical answers stay in English until the asked language's pack is reviewed;
 * `notice` then says so. `draft` marks a draft translation of the non-clinical "saved for the doctor" reply.
 */
export type CareQuestionResult =
  | { kind: 'answered'; answer: string; sourceText: string; sourceRevision: number; saved: false; factIds?: string[]; language: LanguageCode; notice: string | null }
  | { kind: 'deferred'; answer: string; saved: true; question: CareQuestion; language: LanguageCode; draft: boolean };

const DEFERRED_PLAN: Record<LanguageCode, { text: string; draft: boolean }> = {
  en: { text: 'The doctor did not say this in your current care plan. Your exact question is saved for the doctor. For medical concerns now, speak to a clinician.', draft: false },
  hi: { text: 'डॉक्टर ने आपकी मौजूदा देखभाल योजना में यह नहीं बताया है। आपका सवाल जैसा आपने पूछा, डॉक्टर के लिए सहेज लिया गया है। अभी कोई चिकित्सा चिंता हो तो किसी डॉक्टर या नर्स से बात करें।', draft: true },
  ta: { text: 'உங்கள் தற்போதைய சிகிச்சைத் திட்டத்தில் மருத்துவர் இதைச் சொல்லவில்லை. நீங்கள் கேட்ட கேள்வி அப்படியே மருத்துவருக்காகச் சேமிக்கப்பட்டது. இப்போது மருத்துவக் கவலை இருந்தால், மருத்துவர் அல்லது செவிலியரிடம் பேசுங்கள்.', draft: true },
};

/**
 * The Ayushman desk claim pack runs on an illustrative demo rule (one angioplasty package), so it is
 * offered only with synthetic data until official, sourced package rules are loaded.
 */
const CLAIMS_SYNTHETIC_ONLY = 'The Ayushman desk claim pack uses illustrative demo rules and works only with synthetic data until official package rules are loaded.';
function requireSyntheticClaimCase(encounterId: string): void {
  if (!/^SYN-[A-Za-z0-9-]+$/.test(encounterId)) throw new Error(CLAIMS_SYNTHETIC_ONLY);
}

function requireSyntheticMitra(input: AttachmentAction): void {
  requireSyntheticClaimCase(input.encounterId);
  if (input.actorRole !== 'mitra') throw new Error('A Mitra must manage claim documents');
  if (input.id !== 'stent-label') throw new Error('Unsupported document type');
  if (!input.actionId.trim()) throw new Error('Action ID required');
}

function checkedFile(name: string, mime: string, bytes: Uint8Array): void {
  if (!/^[^\\/\u0000-\u001f]{1,128}$/.test(name)) throw new Error('Invalid file name');
  if (bytes.length < 32 || bytes.length > 2 * 1024 * 1024) throw new Error('Document must be 32 bytes to 2 MB');
  const buffer = Buffer.from(bytes);
  const signature = mime === 'image/png' && name.toLowerCase().endsWith('.png') && buffer.subarray(0, 8).equals(Buffer.from('89504e470d0a1a0a', 'hex'));
  const jpeg = mime === 'image/jpeg' && /\.jpe?g$/i.test(name) && buffer.subarray(0, 3).equals(Buffer.from('ffd8ff', 'hex'));
  const pdf = mime === 'application/pdf' && name.toLowerCase().endsWith('.pdf') && buffer.subarray(0, 5).toString() === '%PDF-';
  if (!signature && !jpeg && !pdf) throw new Error('Only PNG, JPEG, or PDF documents with matching file content are allowed');
}

export class VisitService {
  private readonly store: VisitStore;

  constructor(path = defaultDatabasePath()) {
    this.store = new VisitStore(path);
  }

  close(): void { this.store.close(); }
  create(encounter: Encounter): void { this.store.create(encounter); }
  get(id: string): VisitSnapshot | null { return this.store.get(id); }
  getAttachment(id: string, attachmentId: string) { return this.store.getAttachment(id, attachmentId); }
  listCareQuestions(id: string): CareQuestion[] { return this.store.listCareQuestions(id); }
  resetSyntheticCase(id: string): VisitSnapshot { return this.store.resetSyntheticCase(id); }

  askCareQuestion(input: { encounterId: string; actionId: string; exactText: string; language?: LanguageCode }): CareQuestionResult {
    if (!isVisitIdForMode(input.encounterId, dataMode())) throw new Error('Visit not found');
    if (!input.actionId.trim()) throw new Error('Action ID required');
    const exactText = input.exactText.trim();
    if (exactText.length < 3 || exactText.length > 280) throw new Error('Question must be 3 to 280 characters');
    const snapshot = this.store.get(input.encounterId);
    if (!snapshot) throw new Error('Visit not found');

    // P7: a multi-item plan answers only from its confirmed, currently published items. Questions may be asked in
    // English, Hindi or Tamil; the clinical answer is in the playback language (English until a pack is reviewed).
    const asked = input.language ?? 'en';
    if (snapshot.encounter.facts.some(fact => isCareKind(fact.kind))) {
      const plan = currentCarePlan(snapshot.encounter);
      const playback = snapshot.outputs.patient_playback;
      const published = playback.status === 'current' && planBlockers(plan).length === 0;
      const found = published ? answerPlanQuestion(plan.entries.map(entry => ({ factId: entry.factId, item: entry.item })), exactText) : null;
      if (found) {
        const { language, notice } = playbackLanguage(asked);
        return { kind: 'answered', answer: found.answer, sourceText: found.sourceText, sourceRevision: playback.sourceRevision!, saved: false,
          factIds: found.factIds, language, notice };
      }
      const question = this.store.addCareQuestion(input.encounterId, input.actionId, exactText, published ? playback.sourceRevision : null);
      return { kind: 'deferred', answer: DEFERRED_PLAN[asked].text, saved: true, question, language: asked, draft: DEFERRED_PLAN[asked].draft };
    }
    const fact = currentFact(snapshot.encounter, 'care-instruction');
    const instruction = fact && fact.status === 'confirmed' && snapshot.outputs.patient_playback.status === 'current'
      ? readInstruction(fact.value) : null;
    const current = instruction && fact?.source.exactText === instruction.exactText ? instruction : null;
    const answer = current ? answerCareQuestion(current, exactText) : null;
    if (answer && fact) return { kind: 'answered', answer, sourceText: fact.source.exactText!, sourceRevision: fact.revision, saved: false, language: 'en', notice: null };
    const question = this.store.addCareQuestion(input.encounterId, input.actionId, exactText, fact?.revision ?? null);
    return { kind: 'deferred', answer: 'The current confirmed instruction does not answer that. Your exact question is saved for the doctor. For medical concerns now, speak to a clinician.',
      saved: true, question, language: 'en', draft: false };
  }

  uploadAttachment(input: UploadAttachmentInput): CommandResult {
    requireSyntheticMitra(input);
    checkedFile(input.name, input.mime, input.bytes);
    const hash = createHash('sha256').update(input.bytes).digest('hex');
    return this.store.uploadAttachment(input.encounterId, input.expectedRevision, input.actionId,
      JSON.stringify({ ...input, bytes: undefined, sha256: hash }),
      { attachmentId: input.id, name: input.name, mime: input.mime, sha256: hash, bytes: input.bytes });
  }

  reviewAttachment(input: ReviewAttachmentInput): CommandResult {
    requireSyntheticMitra(input);
    const size = canonicalImplantSize(input.reviewedValue);
    if (!size) throw new Error('Enter the size printed on the label, such as 3 × 18 mm');
    if (!input.reviewer.trim() || input.reviewer.length > 80) throw new Error('A demo reviewer name is required');
    return this.store.reviewAttachment(input.encounterId, input.expectedRevision, input.actionId,
      JSON.stringify({ ...input, reviewedValue: size }), { attachmentId: input.id, value: size, reviewer: input.reviewer.trim() });
  }

  removeAttachment(input: AttachmentAction): CommandResult {
    requireSyntheticMitra(input);
    return this.store.removeAttachment(input.encounterId, input.expectedRevision, input.actionId, JSON.stringify(input), input.id);
  }

  acknowledgePreparedRecord(input: AcknowledgeInput): CommandResult {
    requireSyntheticClaimCase(input.encounterId);
    if (input.actorRole !== 'doctor') throw new Error('Doctor acknowledgment required');
    if (!input.typedName.trim() || input.typedName.length > 80) throw new Error('Demo doctor name required');
    if (!input.registration.trim() || input.registration.length > 80) throw new Error('Demo registration number required');
    if (!input.actionId.trim()) throw new Error('Action ID required');
    return this.store.acknowledgePreparedRecord(input.encounterId, input.expectedRevision, input.actionId,
      JSON.stringify(input), input.typedName.trim(), input.registration.trim());
  }

  exportPreparedPack(id: string): Promise<{ bytes: Uint8Array; fileName: string }> {
    const snapshot = this.store.get(id);
    requireSyntheticClaimCase(id);
    if (!snapshot) throw new Error('Synthetic visit not found');
    const evidence = snapshot.attachments.find(item => item.id === demoAngioplastyRule.documentId);
    if (snapshot.outputs.claim_pack.status !== 'current' || !snapshot.acknowledgment ||
        snapshot.acknowledgment.ruleVersion !== demoAngioplastyRule.version ||
        snapshot.acknowledgment.evidenceSha256 !== evidence?.sha256 ||
        !evaluateClaim(snapshot.encounter, snapshot.attachments, demoAngioplastyRule).ready) {
      throw new Error('Current doctor acknowledgment required before export');
    }
    return buildClaimPackPdf(snapshot).then(bytes => ({ bytes, fileName: `pakka-${id}-revision-${snapshot.acknowledgment!.revision}.pdf` }));
  }

  execute(envelope: CommandEnvelope): CommandResult {
    if (envelope.actorRole !== envelope.command.actorRole) throw new Error('Actor role mismatch');
    if (!envelope.actionId.trim()) throw new Error('Action ID required');
    return this.store.run(
      envelope.encounterId,
      envelope.expectedRevision,
      envelope.actionId,
      JSON.stringify(envelope),
      envelope.actorRole,
      envelope.command.factId,
      `fact.${{ propose: 'proposed', confirm: 'confirmed', correct: 'corrected', withdraw: 'withdrawn' }[envelope.command.type]}`,
      encounter => applyFactCommand(encounter, envelope.command)
    );
  }

  /**
   * P2: dictated notes → proposed items and dose guard. Writes nothing. Notes may be English, Hindi, Tamil or a mix
   * (the `language` is the doctor's; every item keeps the doctor's own words for confirmation).
   */
  structureCarePlan(id: string, input: { actorRole: ActorRole; notesText: string; language: string }): StructureView {
    if (input.actorRole !== 'doctor') throw new Error('Only a doctor can structure care plan notes');
    if (!isLanguageCode(input.language)) throw new Error('Unsupported language');
    const notes = input.notesText.trim();
    if (!notes || notes.length > 4000) throw new Error('Notes must be 1 to 4000 characters');
    const snapshot = this.store.get(id);
    if (!snapshot) throw new Error('Visit not found');
    return structureView(snapshot.encounter, notes);
  }

  /** P3: one server-computed view of the care plan. */
  carePlan(id: string, language: LanguageCode, view: 'doctor' | 'patient') {
    const snapshot = this.store.get(id);
    if (!snapshot) throw new Error('Visit not found');
    const attemptAt = snapshot.events.findLast(event => event.factId === 'teachback-attempt')?.at ?? null;
    return carePlanView(snapshot.encounter, snapshot.outputs.patient_playback, language, view, attemptAt);
  }

  publishOutput(id: string, kind: OutputKind, expectedRevision: number, actionId: string, actorRole: ActorRole): CommandResult {
    if (kind !== 'patient_playback') throw new Error('Only patient playback publication is available in the core service');
    const result = this.store.run(
      id, expectedRevision, actionId,
      JSON.stringify({ id, kind, expectedRevision, actionId, actorRole }),
      actorRole, null, 'output.published',
      encounter => {
        if (actorRole !== 'doctor') throw new Error('A doctor must publish the care plan');
        // Multi-item care plan (P4): every item confirmed and complete.
        if (encounter.facts.some(fact => isCareKind(fact.kind))) {
          const blockers = planBlockers(currentCarePlan(encounter));
          if (blockers.length) throw new Error(`Care plan not ready: ${blockers[0]}`);
          return { encounter: { ...encounter, revision: encounter.revision + 1 }, invalidated: [], published: [kind] };
        }
        const fact = currentFact(encounter, 'care-instruction');
        if (actorRole !== 'doctor' || !fact || fact.kind !== 'clinical_instruction' || fact.status !== 'confirmed')
          throw new Error('A doctor-confirmed clinical instruction is required');
        const instruction = readInstruction(fact.value);
        if (!instruction || instruction.exactText !== fact.source.exactText)
          throw new Error('A structured instruction with its exact source is required');
        return { encounter: { ...encounter, revision: encounter.revision + 1 }, invalidated: [], published: [kind] };
      }
    );
    return result;
  }
}
