// Server-computed views of the care plan (docs/api-contract-phase2.md P2–P3), so screens never
// parse fact values. Pure functions over the visit record.
import {
  careFactKind, careItemTypes, currentCarePlan, formatCareItem, isCareKind, missingMedicineSlots, planBlockers,
  type CareItem, type CareItemType, type MedicineItem,
} from './care-plan';
import { packFor } from './language-packs';
import { languageInfo, type LanguageCode } from './languages';
import type { Encounter } from './model';
import { DRAFT_MEDICINE_LANGUAGES, medicineSentence } from './medicine-sentences';
import { doseGuard, structureNotes } from './notes';
import { comparePlanTeachBack, readPlanTeachBackAttempt } from './teachback-plan';

export interface MedicineView {
  name: string; strength: string | null; form: string | null; dose: string | null; timesPerDay: number | null;
  schedule: string | null; slots: { morning: boolean; afternoon: boolean; night: boolean } | null;
  food: 'before' | 'after' | 'with' | null; duration: { count: number; unit: string; text: string } | null;
}

function plural(count: number, word: string): string {
  return `${count} ${word}${count === 1 || word.endsWith('s') || word === 'ml' ? '' : 's'}`;
}

export function medicineView(item: MedicineItem): MedicineView {
  const schedule = item.schedule?.split('-');
  return {
    name: item.name,
    strength: item.strength,
    form: item.dose?.form ?? null,
    dose: item.dose ? plural(item.dose.count, item.dose.form) : null,
    timesPerDay: item.timesPerDay,
    schedule: item.schedule,
    // Only a dictated pattern gives time-of-day slots; "three times a day" says nothing about when.
    slots: schedule ? { morning: schedule[0] !== '0', afternoon: schedule[1] !== '0', night: schedule[2] !== '0' } : null,
    food: item.mealTiming ? (item.mealTiming.split(' ')[0] as MedicineView['food']) : null,
    duration: item.duration ? { ...item.duration, text: plural(item.duration.count, item.duration.unit) } : null,
  };
}

export function itemSummary(item: CareItem): string {
  if (item.type === 'medicine') {
    const view = medicineView(item);
    return [
      [item.name, item.strength].filter(Boolean).join(' '),
      view.dose,
      item.timesPerDay ? `${item.timesPerDay} ${item.timesPerDay === 1 ? 'time' : 'times'} a day${item.schedule ? ` (${item.schedule})` : ''}` : null,
      item.mealTiming,
      view.duration?.text ?? null,
    ].filter(Boolean).join(' · ');
  }
  if (item.type === 'test') return [item.name, item.when].filter(Boolean).join(' · ');
  return item.text;
}

export function itemMissing(item: CareItem): string[] {
  return item.type === 'medicine' ? missingMedicineSlots(item) : [];
}

function itemDetail(item: CareItem): { medicine?: MedicineView; test?: { name: string; when: string | null } } {
  if (item.type === 'medicine') return { medicine: medicineView(item) };
  if (item.type === 'test') return { test: { name: item.name, when: item.when } };
  return {};
}

// ---- P2 structure -----------------------------------------------------------------------------

export interface StructuredItemView {
  factId: string; kind: string; exactText: string; value: string; summary: string; missing: string[];
  medicine?: MedicineView; test?: { name: string; when: string | null };
}
export interface StructureView {
  extractor: 'rules';
  items: StructuredItemView[];
  unparsed: { exactText: string; reason: string }[];
  doseGuard: { id: string; factId: string; type: string; text: string; start: number; end: number }[];
}

const UNPARSED_REASON = 'Not recognised as one item. Write one medicine, test or instruction per sentence, with the medicine named and how often to take it.';

/** Next free id per type, counting every existing fact of that kind (withdrawn ones too). */
function nextIds(encounter: Encounter): Record<CareItemType, number> {
  const next = Object.fromEntries(careItemTypes.map(type => [type, 1])) as Record<CareItemType, number>;
  for (const fact of encounter.facts) {
    if (!isCareKind(fact.kind)) continue;
    const match = /^care-(medicine|test|warning|avoid|followup)-(\d+)$/.exec(fact.id);
    if (match) next[match[1] as CareItemType] = Math.max(next[match[1] as CareItemType], Number(match[2]) + 1);
  }
  return next;
}

export function structureView(encounter: Encounter, notesText: string): StructureView {
  const structured = structureNotes(notesText);
  const next = nextIds(encounter);
  const items: StructuredItemView[] = structured.proposals.map(({ item }) => {
    const factId = `care-${item.type}-${next[item.type]++}`;
    return { factId, kind: careFactKind(item.type), exactText: item.exactText, value: JSON.stringify(item),
      summary: itemSummary(item), missing: itemMissing(item), ...itemDetail(item) };
  });
  const drugNames = structured.proposals.flatMap(({ item }) => item.type === 'medicine' ? [item.name] : []);
  const guard: StructureView['doseGuard'] = [];
  const seen = new Set<string>();
  for (const item of items) {
    if (seen.has(item.exactText)) continue; // several tests from one sentence share its spans
    seen.add(item.exactText);
    for (const span of doseGuard(item.exactText, drugNames)) {
      guard.push({ id: `g${guard.length + 1}`, factId: item.factId, type: span.kind, text: span.text, start: span.start, end: span.end });
    }
  }
  return {
    extractor: 'rules',
    items,
    unparsed: structured.unrecognised.map(exactText => ({ exactText, reason: UNPARSED_REASON })),
    doseGuard: guard,
  };
}

// ---- P3 care-plan view ------------------------------------------------------------------------

export type OutputState = { status: 'not_created' | 'current' | 'stale'; sourceRevision: number | null };

export interface PlaybackLine { factId: string; kind: string; text: string; spokenText: string; verbatim: string[]; medicine?: MedicineView;
  /** A draft medicine sentence in the patient's language (medicine-sentences.ts), shown under the English line. */
  draft?: { language: LanguageCode; text: string }; }

const spokenUnits: [RegExp, string][] = [
  [/\b(\d+(?:\.\d+)?) mg\b/g, '$1 milligrams'], [/\b(\d+(?:\.\d+)?) mcg\b/g, '$1 micrograms'],
  [/\b(\d+(?:\.\d+)?) ml\b/g, '$1 millilitres'], [/\b(\d+(?:\.\d+)?) g\b/g, '$1 grams'], [/\b(\d+(?:\.\d+)?) iu\b/g, '$1 international units'],
];

function verbatimParts(item: CareItem): string[] {
  if (item.type === 'medicine') return [item.name, item.strength].filter((part): part is string => Boolean(part));
  if (item.type === 'test') return [item.name];
  return [item.text];
}

/**
 * Languages whose care-plan sentences are written (care-plan.ts: "Take one tablet of … after food …"). A reviewed
 * pack is not enough on its own: without these sentences a Hindi or Tamil plan would be English words in a Hindi or
 * Tamil voice. Add a language here only together with its sentences, reviewed by a fluent clinician.
 */
const CLINICAL_SENTENCES: readonly LanguageCode[] = ['en'];

/** Clinical lines come only from a reviewed pack that has its care-plan sentences. Today that is English only. */
export function playbackLanguage(requested: LanguageCode): { language: LanguageCode; languageStatus: 'reviewed' | 'awaiting_review'; notice: string | null } {
  const reviewed = packFor(requested).status === 'reviewed';
  if (reviewed && CLINICAL_SENTENCES.includes(requested)) return { language: requested, languageStatus: 'reviewed', notice: null };
  const name = languageInfo[requested].name;
  return { language: 'en', languageStatus: 'awaiting_review',
    notice: `Medicine instructions are in English for now: ${reviewed ? `${name} instructions are not written yet` : `${name} is awaiting review by a fluent speaker`}.` };
}

/** P3 teach-back block: the latest attempt compared with the plan it was made against. */
function teachbackView(encounter: Encounter, playbackOutput: OutputState, current: boolean, plan: ReturnType<typeof currentCarePlan>, attemptAt: string | null) {
  const fact = encounter.facts.findLast(item => item.id === 'teachback-attempt');
  const attempt = fact && fact.status !== 'withdrawn' ? readPlanTeachBackAttempt(fact.value, fact.source.exactText) : null;
  if (!attempt) return { status: 'none' as const };
  const base = { attempt: { exactText: attempt.text, language: attempt.language, at: attemptAt } };
  if (!current || attempt.playbackRevision !== playbackOutput.sourceRevision) {
    return { status: 'stale' as const, ...base, result: null, resultText: null, perMedicine: [] };
  }
  const medicines = plan.entries.flatMap(entry => entry.item.type === 'medicine' ? [{ factId: entry.factId, item: entry.item }] : []);
  return { status: 'current' as const, ...base, ...comparePlanTeachBack(medicines, attempt.text, attempt.language) };
}

export function carePlanView(encounter: Encounter, playbackOutput: OutputState, requested: LanguageCode, view: 'doctor' | 'patient', attemptAt: string | null = null,
  options: { draftSentences?: boolean } = {}) {
  const plan = currentCarePlan(encounter);
  const blockers = planBlockers(plan);
  const language = playbackLanguage(requested);
  const current = playbackOutput.status === 'current' && blockers.length === 0;
  // Draft Hindi/Tamil medicine sentences only when asked for (the synthetic demo) and only beside the English line.
  const draftLanguage = options.draftSentences && language.language !== requested && DRAFT_MEDICINE_LANGUAGES.includes(requested) ? requested : null;
  const lines: PlaybackLine[] = current ? plan.entries.map(entry => {
    const text = formatCareItem(entry.item);
    return { factId: entry.factId, kind: entry.fact.kind, text,
      spokenText: spokenUnits.reduce((out, [regex, replacement]) => out.replace(regex, replacement), text),
      verbatim: verbatimParts(entry.item),
      ...(entry.item.type === 'medicine' ? { medicine: medicineView(entry.item) } : {}),
      ...(draftLanguage && entry.item.type === 'medicine' && medicineSentence(entry.item, draftLanguage)
        ? { draft: { language: draftLanguage, text: medicineSentence(entry.item, draftLanguage)! } } : {}) };
  }) : [];
  return {
    revision: encounter.revision,
    items: view === 'patient' ? [] : plan.entries.map(entry => ({
      factId: entry.factId, kind: entry.fact.kind, status: entry.confirmed ? 'confirmed' : 'proposed', revision: entry.fact.revision,
      exactText: entry.item.exactText, summary: itemSummary(entry.item), missing: itemMissing(entry.item), ...itemDetail(entry.item),
    })),
    allConfirmed: plan.entries.length > 0 && plan.entries.every(entry => entry.confirmed),
    blockers: view === 'patient' ? [] : blockers,
    playback: {
      status: playbackOutput.status === 'current' && !current ? 'stale' : playbackOutput.status,
      sourceRevision: playbackOutput.sourceRevision,
      requestedLanguage: requested,
      ...language,
      lines,
    },
    teachback: teachbackView(encounter, playbackOutput, current, plan, attemptAt),
    guide: { status: 'not_created' as const },
  };
}
