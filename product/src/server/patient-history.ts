// Patient history: one patient's visits at this hospital and what happened in each, in one place. A patient's visits are
// linked by their patient account and by their ABHA (simulated). What a reader sees follows the same rules as the screens:
//   doctor, nurse, admin  everything clinical (complaints, vitals, alerts, plans, forms, tasks, documents, timeline)
//   desk                  visits, published plans, documents and claim status, forms, tasks (no vitals or alerts)
//   patient               their own visits, published plans and records consents
// Built from the record only; names and complaints English first for staff, the patient's own words beside them.
import { currentCarePlan, formatCareItem } from '../domain/care-plan';
import { formStatus, formTemplate } from '../domain/forms';
import { maskAbha, RECORD_LABEL } from '../domain/abha';
import type { SessionUser } from './auth-store';
import { authStore } from './auth';
import { demoService } from './demo';
import { formStore } from './form-store';
import { formView } from './form-service';
import { healthIdStore } from './health-id-store';
import { registrationService } from './registration-demo';
import { taskStore } from './task-store';
import { visitLabel } from './visit-label';
import { vitalsService } from './vitals-http';
import { staffEnglish } from './worklist-english';

export type HistoryKind = 'visit' | 'vitals' | 'alert' | 'plan' | 'form' | 'task' | 'document' | 'consent' | 'record';
export interface TimelineEntry { at: string; kind: HistoryKind; visitId: string; text: string; detail?: string; by?: string; urgent?: boolean }
export interface HistoryVisit {
  encounterId: string; token: string | null; day: string | null; department: string | null; current: boolean;
  problem: { english: string | null; original: string | null } | null;
  plan: { status: 'published' | 'changed' | 'none'; lines: string[] };
  vitals?: { at: string; text: string; urgent: boolean }[];
  alerts?: { at: string; text: string; status: string }[];
  form?: { status: string; consent: string | null };
  documents?: { name: string; reviewed: boolean }[];
  tasks?: { at: string; title: string; status: string; from: string; to: string }[];
}
export interface PatientHistory {
  scope: 'clinical' | 'desk' | 'patient';
  patient: { name: string | null; original: string | null; age: string | null; sex: string | null; abha: string | null };
  visits: HistoryVisit[];
  timeline: TimelineEntry[];
  consents: { at: string; who: string; types: string; status: string; until: string | null }[];
  notice: string;
}

const VITAL: Record<string, string> = { bp: 'BP', pulse: 'pulse', temperature: 'temperature', spo2: 'SpO2', rr: 'breathing rate', weight: 'weight', height: 'height', sugar: 'sugar' };

/** This visit and every other visit linked to the same patient (account or ABHA), newest first. */
export function linkedVisits(id: string): string[] {
  const viaAccount = authStore().otherVisitsOfPatient(id);
  const link = healthIdStore().link(id);
  const viaAbha = link ? healthIdStore().otherVisits(link.abha, id) : [];
  const all = [...new Set([id, ...viaAccount, ...viaAbha])].filter(item => demoService().get(item));
  const day = (item: string) => registrationService().get(item)?.day ?? '';
  return all.sort((a, b) => (a === id ? -1 : b === id ? 1 : day(b).localeCompare(day(a))));
}

export function patientHistory(id: string, user: SessionUser): PatientHistory | null {
  const snapshot = demoService().get(id);
  if (!snapshot) return null;
  const scope: PatientHistory['scope'] = user.role === 'patient' ? 'patient' : user.role === 'desk' ? 'desk' : 'clinical';
  const staff = scope !== 'patient';
  const clinical = scope === 'clinical';
  const field = (visitId: string, name: string) => demoService().get(visitId)?.encounter.facts.findLast(fact => fact.kind === `registration_${name}`)?.value ?? null;
  const name = field(id, 'name');
  const english = staff ? staffEnglish(name, 'name') : null;
  const link = healthIdStore().link(id);
  const timeline: TimelineEntry[] = [];
  const consents: PatientHistory['consents'] = [];

  const visits: HistoryVisit[] = linkedVisits(id).map(visitId => {
    const visit = demoService().get(visitId)!;
    const receipt = registrationService().get(visitId);
    const label = visitLabel(visitId);
    const problem = field(visitId, 'problem');
    const plan = currentCarePlan(visit.encounter);
    const playback = visit.outputs.patient_playback.status;
    const planStatus: HistoryVisit['plan']['status'] = !plan.entries.length || playback === 'not_created' ? 'none' : playback === 'current' ? 'published' : 'changed';
    const lines = planStatus === 'published' ? plan.entries.map(entry => formatCareItem(entry.item)) : [];
    const first = visit.events[0]?.at ?? (receipt?.day ? `${receipt.day}T09:00:00+05:30` : new Date().toISOString());
    timeline.push({ at: first, kind: 'visit', visitId, text: `Visit${label ? ` ${label.token}` : ''}${receipt?.department ? ` · ${receipt.department}` : ''}`,
      detail: problem ? (staff ? staffEnglish(problem, 'text')?.text ?? problem : problem) : undefined });
    const publishedAt = visit.events.findLast(event => event.type.includes('publish'))?.at;
    if (planStatus !== 'none' && publishedAt) timeline.push({ at: publishedAt, kind: 'plan', visitId, text: planStatus === 'published' ? 'Care plan published' : 'Care plan changed after publishing', detail: lines.slice(0, 2).join(' ') || undefined });
    const entry: HistoryVisit = {
      encounterId: visitId, token: label?.token ?? null, day: receipt?.day ?? null, department: receipt?.department ?? (visitId.includes('IPD') ? 'Inpatient' : null),
      current: visitId === id, problem: problem ? { english: staff ? staffEnglish(problem, 'text')?.text ?? null : null, original: problem } : null, plan: { status: planStatus, lines },
    };
    if (clinical) {
      const records = vitalsService().records(visitId).filter(record => !record.withdrawn);
      entry.vitals = records.map(record => ({ at: record.recordedAt, urgent: record.readings.some(reading => reading.flag === 'urgent'),
        text: record.readings.map(reading => `${VITAL[reading.kind] ?? reading.kind} ${reading.value}${reading.unit === '%' ? '%' : ` ${reading.unit}`}`).join(', ') }));
      for (const record of records) timeline.push({ at: record.recordedAt, kind: 'vitals', visitId, text: 'Vitals recorded', by: record.recordedBy.name,
        detail: record.readings.map(reading => `${VITAL[reading.kind] ?? reading.kind} ${reading.value}`).join(', '), urgent: record.readings.some(reading => reading.flag === 'urgent') });
      const alerts = registrationService().listSafetyAlerts().filter(alert => alert.encounterId === visitId);
      entry.alerts = alerts.map(alert => ({ at: alert.createdAt, status: alert.status, text: staffEnglish(alert.exactText, 'text')?.text ?? alert.exactText }));
      for (const alert of alerts) timeline.push({ at: alert.createdAt, kind: 'alert', visitId, text: alert.source === 'vitals' ? 'Urgent vitals alert' : 'Danger words said',
        detail: `“${staffEnglish(alert.exactText, 'text')?.text ?? alert.exactText}” · ${alert.status === 'pending' ? 'not yet acknowledged' : `acknowledged by ${alert.reviewedBy ?? 'staff'}`}`, urgent: alert.status === 'pending' });
    }
    if (staff) {
      const template = formTemplate('admission');
      const record = template && visitId.includes('IPD') ? formStore().current(visitId, template.id) : null;
      if (template && visitId.includes('IPD')) {
        entry.form = { status: formStatus(template, record).replace(/_/g, ' '), consent: record?.consent ? `${record.consent.decision}${record.consent.witness ? `, witnessed by ${record.consent.witness.name}` : ', not yet witnessed'}` : null };
        for (const saved of formView(template, visitId).history.slice(0, 5)) timeline.push({ at: saved.at, kind: 'form', visitId, text: `Admission form saved (version ${saved.revision})`, by: saved.by.name });
      }
      entry.documents = visit.attachments.map(item => ({ name: item.name, reviewed: Boolean(item.reviewedAt || Object.keys(item.reviewFields ?? {}).length) }));
      for (const item of visit.attachments) if (item.reviewedAt) timeline.push({ at: item.reviewedAt, kind: 'document', visitId, text: `Document reviewed: ${item.name}`, by: item.reviewedBy ?? undefined });
      const tasks = taskStore().forEncounter(visitId, 20);
      entry.tasks = tasks.map(task => ({ at: task.createdAt, title: task.title, status: task.status, from: task.sender.name, to: task.recipient.name }));
      for (const task of tasks) timeline.push({ at: task.createdAt, kind: 'task', visitId, text: `Task: ${task.title}`, detail: `${task.sender.name} → ${task.recipient.name} · ${task.status}`, urgent: task.priority === 'urgent' && (task.status === 'sent' || task.status === 'acknowledged') });
    }
    for (const consent of healthIdStore().consents(visitId)) {
      consents.push({ at: consent.requestedAt, who: consent.requester.name, types: consent.types.map(type => RECORD_LABEL[type]).join(', '), status: consent.status, until: consent.expiresAt });
      timeline.push({ at: consent.decidedAt ?? consent.requestedAt, kind: 'consent', visitId, text: `Records request by ${consent.requester.name}: ${consent.status}`, detail: consent.words ? `Patient said “${consent.words}”` : undefined });
    }
    return entry;
  });

  timeline.sort((a, b) => b.at.localeCompare(a.at));
  return {
    scope,
    patient: { name: english?.text ?? name, original: english && english.text !== name ? name : null, age: field(id, 'age'), sex: field(id, 'sex'), abha: link ? maskAbha(link.abha) : null },
    visits, timeline: timeline.slice(0, 120), consents,
    notice: scope === 'patient' ? 'Your visits at this hospital and the care plans your doctor published.'
      : 'Built from this hospital’s record only (no AI). Visits are linked by the patient’s account and ABHA. Records from other hospitals stay behind the patient’s consent (ABHA panel).',
  };
}
