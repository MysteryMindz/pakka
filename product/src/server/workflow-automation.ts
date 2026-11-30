import { randomUUID } from 'node:crypto';
import { evaluateClaim } from '../domain/claims';
import { claimPackage } from '../domain/claim-packages';
import type { VisitSnapshot } from './store';
import { authStore } from './auth';
import type { AuthStore, SessionUser, StaffRole } from './auth-store';
import { TaskStore, taskStore } from './task-store';
import { CareTeamStore, careTeamStore, type CareTeam } from './care-team-store';

type WorkflowDeps = { auth?: AuthStore; tasks?: TaskStore; careTeam?: CareTeamStore };
type Stage = 'doctor_answer' | 'doctor_confirm' | 'desk_document' | 'desk_review' | 'doctor_conflict' | 'doctor_signoff' | 'desk_download';
const targetRole: Record<Stage, StaffRole> = {
  doctor_answer: 'doctor', doctor_confirm: 'doctor', desk_document: 'desk', desk_review: 'desk', doctor_conflict: 'doctor', doctor_signoff: 'doctor', desk_download: 'desk',
};

export type WorkflowResult =
  | { status: 'sent'; taskId: string; recipientName: string }
  | { status: 'already_open'; taskId: string; recipientName: string }
  | { status: 'choose_recipient'; role: StaffRole }
  | { status: 'no_step' };

/**
 * Recipient rule: automation never guesses between people.
 * 1. The case's care team: the assigned treating doctor or Ayushman Mitra, if that account is still active.
 * 2. With nobody assigned, only when exactly one active account holds the role.
 * Otherwise nothing is sent and the screen asks for an assignment (or an exact person in /tasks).
 * When the sender already holds the target role, they are doing the next step themselves, so nobody is tasked.
 */
function recipientFor(auth: AuthStore, team: CareTeam, role: StaffRole, sender: SessionUser) {
  if (sender.role === role) return null;
  const active = auth.listUsers().filter(user => !user.disabled && user.role === role);
  const assigned = role === 'doctor' || role === 'desk' ? team[role] : null;
  if (assigned) return active.find(user => user.id === assigned.id) ?? null;
  const candidates = active.filter(user => user.id !== sender.id);
  return candidates.length === 1 ? candidates[0] : null;
}

function stageFor(snapshot: VisitSnapshot): { stage: Stage; title: string; message: string } | null {
  if (snapshot.encounter.kind !== 'inpatient' || !snapshot.encounter.id.startsWith('SYN-')) return null;
  // No package chosen: there is no checklist, so there is nothing to hand off.
  const rule = claimPackage(snapshot.claimPackage?.ruleId);
  if (!rule) return null;
  const checklist = evaluateClaim(snapshot.encounter, snapshot.attachments, rule);
  const statusOf = (id: string) => checklist.items.find(item => item.id === id)!;
  const facts = rule.clinicalFacts.map(fact => ({ fact, item: statusOf(fact.id) }));
  const documents = rule.documents.map(document => ({ document, item: statusOf(document.id) }));
  const missingFacts = facts.filter(entry => entry.item.status === 'missing');
  const proposedFacts = facts.filter(entry => entry.item.status === 'proposed');
  const conflicts = documents.filter(entry => entry.item.status === 'conflict');
  const missingDocuments = documents.filter(entry => entry.item.status === 'missing');
  const unreviewed = documents.filter(entry => entry.item.status === 'present_unreviewed');
  const names = (list: { label: string }[]) => list.map(entry => entry.label.toLowerCase()).join(', ');
  if (conflicts.length) return { stage: 'doctor_conflict', title: 'Resolve a claim detail conflict', message: conflicts.map(entry => entry.item.detail).join(' ') };
  if (missingFacts.length) return { stage: 'doctor_answer', title: 'Answer the missing clinical detail',
    message: `${rule.label}. Please answer: ${missingFacts.map(entry => entry.fact.question).join(' ')}` };
  if (proposedFacts.length) return { stage: 'doctor_confirm', title: 'Confirm the doctor transcript',
    message: `Review and confirm the saved words for: ${names(proposedFacts.map(entry => entry.fact))}.` };
  if (missingDocuments.length) return { stage: 'desk_document', title: 'Attach the required document',
    message: `The doctor confirmed the clinical details. Attach the actual ${names(missingDocuments.map(entry => entry.document))}. A spoken mention cannot replace the file.` };
  if (unreviewed.length) return { stage: 'desk_review', title: 'Review the uploaded document',
    message: `Open the attached ${names(unreviewed.map(entry => entry.document))} and record what it actually says.` };
  if (checklist.ready && snapshot.outputs.claim_pack.status !== 'current') return { stage: 'doctor_signoff', title: 'Sign off the prepared claim record', message: 'The checklist is complete. A doctor must acknowledge this exact version before the PDF can be prepared.' };
  if (checklist.ready && snapshot.outputs.claim_pack.status === 'current') return { stage: 'desk_download', title: 'Download the prepared claim pack', message: 'The doctor signed off. Download the prepared PDF for the hospital’s existing filing process.' };
  return null;
}

/**
 * Brings the case's automatic handoffs in line with its checklist: closes open automatic tasks for steps the case has
 * moved past, keeps one open task for the current step, or creates it. Reads the case only; it never changes a fact,
 * an attachment or the claim pack. Throws if the task store fails (callers that must not fail use automateClaimWorkflow).
 */
export function runClaimWorkflow(snapshot: VisitSnapshot, sender: SessionUser, deps: WorkflowDeps = {}): WorkflowResult {
  const tasks = deps.tasks ?? taskStore();
  const next = stageFor(snapshot);
  const prefix = `workflow:${snapshot.encounter.id}:`;
  const stageOf = (actionId: string) => actionId.slice(prefix.length).split(':')[0];
  const open = tasks.openWorkflowTasks(prefix);
  for (const task of open) {
    if (!next || stageOf(task.actionId) !== next.stage) {
      tasks.closeSupersededWorkflowTask(task.id, sender, `Closed automatically: the case moved past this step (revision ${snapshot.encounter.revision}).`);
    }
  }
  if (!next) return { status: 'no_step' };
  const current = open.find(task => stageOf(task.actionId) === next.stage);
  if (current) return { status: 'already_open', taskId: current.id, recipientName: current.recipient.name };
  const team = (deps.careTeam ?? careTeamStore()).current(snapshot.encounter.id);
  const recipient = recipientFor(deps.auth ?? authStore(), team, targetRole[next.stage], sender);
  if (!recipient) return { status: 'choose_recipient', role: targetRole[next.stage] };
  // One open task per step is enforced above (this runs synchronously, so two requests cannot interleave). The ID is
  // unique per handoff: revisions restart after a demo reset and must not revive an old, closed task.
  const task = tasks.create({ actionId: `${prefix}${next.stage}:${snapshot.encounter.revision}:${randomUUID()}`, encounterId: snapshot.encounter.id, sender,
    recipient: { id: recipient.id, name: recipient.name, role: recipient.role as StaffRole },
    title: next.title, message: next.message, transcript: 'Pakka workflow automation', priority: next.stage === 'doctor_conflict' ? 'urgent' : 'normal', source: 'workflow' });
  return { status: 'sent', taskId: task.id, recipientName: recipient.name };
}

/**
 * For routes that have already saved a clinical change: automation is best-effort and must never turn a saved change
 * into an error response. A failure is logged (no patient text) and the change stands.
 */
export function automateClaimWorkflow(snapshot: VisitSnapshot, sender: SessionUser, deps: WorkflowDeps = {}): boolean {
  try {
    return runClaimWorkflow(snapshot, sender, deps).status === 'sent';
  } catch (error) {
    console.error(`[pakka] claim workflow automation failed for ${snapshot.encounter.id}; the saved change stands:`, error instanceof Error ? error.message : 'unknown error');
    return false;
  }
}

export function workflowStage(snapshot: VisitSnapshot): Stage | null { return stageFor(snapshot)?.stage ?? null; }
