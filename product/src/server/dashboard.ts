// "Today" for each staff role: everything done and still to do, on one page. Read-only and built from the same record
// the other screens use (worklist, queue, alerts, tasks, inpatient cases, forms, claims, consents); every row links to
// the screen where it is done. Patient names are shown in English first, the patient's own words beside them.
import type { SessionUser } from './auth-store';
import { evaluateClaim } from '../domain/claims';
import { formStatus, formTemplate } from '../domain/forms';
import { authStore } from './auth';
import { careTeamStore } from './care-team-store';
import { contentStore } from './content-http';
import { demoService } from './demo';
import { formStore } from './form-store';
import { healthIdStore } from './health-id-store';
import { registrationService } from './registration-demo';
import { indiaDay } from './registration-service';
import { knownInpatientCases } from './assistant-skills';
import { taskStore } from './task-store';
import { ruleForCase } from './visit-service';
import { vitalsService } from './vitals-http';
import { voiceLogStore } from './voice-log-store';
import { doctorWorklist } from './worklist';
import { staffEnglish } from './worklist-english';

export type Tone = 'urgent' | 'todo' | 'done' | 'info';
/** A headline count: `done` of `total`, or just a number when there is nothing to finish. */
export interface Tile { label: string; done: number | null; total: number; tone: Tone; href: string; note?: string }
export interface Row { text: string; detail?: string; tone: Tone; href: string }
export interface Section { title: string; empty: string; rows: Row[] }
export interface Dashboard { role: string; day: string; tiles: Tile[]; now: Row[]; sections: Section[] }

const short = (id: string) => id.replace(/^SYN-/, '');
const tone = (remaining: number, urgent = false): Tone => remaining === 0 ? 'done' : urgent ? 'urgent' : 'todo';

/** "Sunita Sharma (GM-001)" with English first; falls back to the token or case id. */
function who(row: { name: string | null; token?: string | null; encounterId: string }): string {
  const english = row.name ? staffEnglish(row.name, 'name')?.text ?? row.name : null;
  return `${english ?? 'Patient'} (${row.token ?? short(row.encounterId)})`;
}

function taskParts(user: SessionUser) {
  const open = (status: string) => status === 'sent' || status === 'acknowledged';
  const inbox = taskStore().list(user, 'inbox');
  const openInbox = inbox.filter(task => open(task.status));
  const now = Date.now();
  const tile: Tile = { label: 'My tasks done', done: inbox.filter(task => task.status === 'completed').length, total: inbox.filter(task => task.status !== 'cancelled').length,
    tone: tone(openInbox.length, openInbox.some(task => task.priority === 'urgent')), href: '/tasks' };
  const rows: Row[] = openInbox.slice(0, 8).map(task => ({ text: task.title, detail: `${short(task.encounterId)} · from ${task.sender.id === user.id ? 'you' : task.sender.name}${task.dueAt ? ` · due ${new Date(task.dueAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}` : ''}`,
    tone: task.priority === 'urgent' || (task.dueAt && Date.parse(task.dueAt) <= now) ? 'urgent' : 'todo', href: `/tasks?visit=${encodeURIComponent(task.encounterId)}` }));
  const waiting = taskStore().list(user, 'sent').filter(task => open(task.status));
  return { tile, rows, waiting: waiting.slice(0, 6).map(task => ({ text: task.title, detail: `${short(task.encounterId)} · with ${task.recipient.name}`, tone: 'info' as Tone, href: '/tasks' })) };
}

function inpatientCases() {
  return knownInpatientCases().map(id => {
    const snapshot = demoService().get(id)!;
    const rule = ruleForCase(snapshot);
    const items = rule ? evaluateClaim(snapshot.encounter, snapshot.attachments, rule).items : [];
    const template = formTemplate('admission');
    const record = template ? formStore().current(id, template.id) : null;
    return { id, rule: rule?.label ?? null, items, form: template ? formStatus(template, record) : null, consent: record?.consent ?? null, team: careTeamStore().current(id) };
  });
}

export function dashboardFor(user: SessionUser): Dashboard {
  const day = indiaDay();
  const rows = doctorWorklist(registrationService(), demoService(), day, vitalsService());
  const alerts = registrationService().listSafetyAlerts().filter(alert => alert.status === 'pending');
  const tasks = taskParts(user);
  const tiles: Tile[] = [];
  const now: Row[] = [];
  const sections: Section[] = [];
  const role = user.role;
  const clinical = role === 'doctor' || role === 'nurse' || role === 'admin';

  if (clinical) for (const alert of alerts.slice(0, 5)) {
    const row = rows.find(item => item.encounterId === alert.encounterId);
    const english = staffEnglish(alert.exactText, 'text');
    now.push({ text: `${alert.source === 'vitals' ? 'Urgent vitals' : 'Danger words'}${row ? `: ${who(row)}` : alert.encounterId ? `: ${short(alert.encounterId)}` : ' at registration'}`,
      detail: `“${english?.text ?? alert.exactText}”`, tone: 'urgent', href: role === 'doctor' && alert.encounterId ? `/doctor/${encodeURIComponent(alert.encounterId)}` : '/nurse' });
  }
  for (const task of tasks.rows.filter(item => item.tone === 'urgent')) now.push({ ...task, text: `Urgent task: ${task.text}` });

  if (role === 'doctor' || role === 'admin') {
    const seen = rows.filter(row => row.status === 'seen').length;
    tiles.push({ label: 'Patients seen today', done: seen, total: rows.length, tone: tone(rows.length - seen), href: '/doctor' });
    const toPublish = rows.filter(row => row.carePlan === 'draft' || row.carePlan === 'stale');
    tiles.push({ label: 'Care plans to publish', done: null, total: toPublish.length, tone: toPublish.length ? 'todo' : 'done', href: '/doctor' });
    sections.push({ title: 'Patients still waiting for you', empty: 'Everyone has been seen.', rows: rows.filter(row => row.status !== 'seen').slice(0, 10).map(row => ({
      text: who(row), detail: `${staffEnglish(row.problem, 'text')?.text ?? row.problem ?? 'no complaint recorded'} · ${row.status === 'called' ? 'called in' : 'waiting'}${row.vitals?.flag === 'urgent' ? ' · URGENT vitals' : ''}`,
      tone: row.vitals?.flag === 'urgent' ? 'urgent' : 'todo', href: `/doctor/${encodeURIComponent(row.encounterId)}` })) });
    sections.push({ title: 'Care plans not yet published', empty: 'Nothing waiting to publish.', rows: toPublish.map(row => ({ text: who(row), detail: row.carePlan === 'stale' ? 'Changed after publishing: publish again' : 'Draft: confirm and publish', tone: 'todo', href: `/doctor/${encodeURIComponent(row.encounterId)}` })) });
    const mine = inpatientCases().filter(item => role === 'admin' || item.team.doctor?.id === user.id || !item.team.doctor);
    const waitingDoctor = mine.flatMap(item => item.items.filter(claim => claim.status === 'proposed' || claim.status === 'conflict').map(claim => ({ item, claim })));
    sections.push({ title: 'Claim details waiting for a doctor', empty: 'No claim detail is waiting for a doctor.', rows: waitingDoctor.slice(0, 8).map(({ item, claim }) => ({
      text: `${short(item.id)}: ${claim.label}`, detail: claim.status === 'conflict' ? 'Conflicting answers: confirm the right one' : 'Heard, not yet confirmed', tone: 'todo', href: `/doctor/${encodeURIComponent(item.id)}` })) });
  }

  if (role === 'nurse' || role === 'admin') {
    const withVitals = rows.filter(row => row.vitals).length;
    tiles.push({ label: 'Vitals taken today', done: withVitals, total: rows.length, tone: tone(rows.length - withVitals), href: '/nurse' });
    tiles.push({ label: 'Safety alerts waiting', done: null, total: alerts.length, tone: alerts.length ? 'urgent' : 'done', href: '/nurse' });
    sections.push({ title: 'Vitals still to take', empty: 'Vitals are taken for everyone today.', rows: rows.filter(row => !row.vitals).slice(0, 10).map(row => ({
      text: who(row), detail: `${row.department} · ${row.status === 'called' ? 'called in' : 'waiting'}`, tone: 'todo', href: `/nurse/visit/${encodeURIComponent(row.encounterId)}` })) });
    const cases = inpatientCases();
    const formsLeft = cases.filter(item => item.form && item.form !== 'complete');
    const toWitness = cases.filter(item => item.consent && !item.consent.witness);
    tiles.push({ label: 'Admission forms complete', done: cases.length - formsLeft.length, total: cases.length, tone: tone(formsLeft.length), href: '/nurse' });
    sections.push({ title: 'Admission forms and consent', empty: 'Every admission form is complete and every consent witnessed.', rows: [
      ...toWitness.map(item => ({ text: `${short(item.id)}: consent to witness`, detail: `Patient said: “${item.consent!.words}”`, tone: 'urgent' as Tone, href: `/forms/admission/${encodeURIComponent(item.id)}` })),
      ...formsLeft.map(item => ({ text: `${short(item.id)}: admission form ${item.form === 'not_started' ? 'not started' : 'in progress'}`, detail: 'Help the patient answer by voice', tone: 'todo' as Tone, href: `/forms/admission/${encodeURIComponent(item.id)}` })),
    ] });
  }

  if (role === 'desk' || role === 'admin') {
    const today = registrationService().listForDay(day);
    const called = today.filter(item => item.called).length;
    tiles.push({ label: 'Tokens called today', done: called, total: today.length, tone: tone(today.length - called), href: '/nurse' });
    // Patients the router could not place go to the fallback department (the registration desk counter).
    let fallback = new Set<string>(['GD']);
    try { fallback = new Set((contentStore().published('departments').data as { code: string; fallback?: boolean }[]).filter(item => item.fallback).map(item => item.code)); } catch { /* keep the default */ }
    const review = today.filter(item => fallback.has(item.record.token.split('-')[0]) && !item.called);
    sections.push({ title: 'Registrations needing desk review', empty: 'No registration needs a desk review.', rows: review.map(item => {
      const row = rows.find(entry => entry.encounterId === item.record.encounterId);
      return { text: row ? who(row) : item.record.token, detail: `${item.record.department} · the patient could not be routed by themselves`, tone: 'todo' as Tone, href: '/nurse' };
    }) });
    const cases = inpatientCases().filter(item => item.rule);
    const ready = cases.filter(item => item.items.every(claim => claim.status === 'ready'));
    tiles.push({ label: 'Claims with every item ready', done: ready.length, total: cases.length, tone: tone(cases.length - ready.length), href: cases[0] ? `/desk/${encodeURIComponent(cases[0].id)}` : '/nurse' });
    sections.push({ title: 'Claim items still open', empty: 'Every claim item is ready.', rows: cases.flatMap(item => item.items.filter(claim => claim.status !== 'ready').map(claim => ({
      text: `${short(item.id)}: ${claim.label}`,
      detail: { missing: 'Missing', proposed: 'Waiting for the doctor', conflict: 'Conflicting answers', present_unreviewed: 'Uploaded: review it' }[claim.status as string] ?? claim.status,
      tone: (claim.status === 'present_unreviewed' ? 'urgent' : 'todo') as Tone, href: `/desk/${encodeURIComponent(item.id)}` }))).slice(0, 12) });
  }

  if (role === 'admin') {
    const users = authStore().listUsers();
    const staff = users.filter(item => item.role !== 'patient');
    tiles.push({ label: 'Active staff accounts', done: null, total: staff.filter(item => !item.disabled).length, tone: 'info', href: '/admin', note: `${staff.filter(item => item.disabled).length} disabled` });
    const voice = voiceLogStore().stats(user, day);
    tiles.push({ label: 'Voice requests today', done: voice.confirmed.voice + voice.confirmed.tap, total: voice.requests, tone: 'info', href: '/voice', note: 'cards done of requests' });
    const since = new Date(Date.now() - 24 * 3600_000).toISOString();
    const denied = authStore().queryAudit({ from: since, limit: 500 }).events.filter(event => event.result === 'denied');
    sections.push({ title: 'Refused access in the last 24 hours', empty: 'No access was refused.', rows: denied.slice(0, 8).map(event => ({
      text: `${event.action}`, detail: `${event.userName ?? 'someone not signed in'}${event.role ? ` (${event.role})` : ''}${event.visitId ? ` · ${short(event.visitId)}` : ''}`, tone: 'info', href: '/admin' })) });
  }

  // Records requests (ABHA, simulated) the patient has not answered yet, for the staff who asked.
  if (role === 'doctor' || role === 'nurse') {
    const waitingConsent = [...rows.map(row => row.encounterId), ...knownInpatientCases()].flatMap(id => healthIdStore().consents(id)
      .filter(item => item.requester.id === user.id && (item.status === 'requested' || item.status === 'granted')).map(item => ({ id, item })));
    if (waitingConsent.length) sections.push({ title: 'Your records requests (ABHA, simulated)', empty: '', rows: waitingConsent.map(({ id, item }) => ({
      text: `${short(id)}: ${item.status === 'granted' ? 'allowed, you can view the records' : 'waiting for the patient'}`, detail: item.status === 'granted' && item.expiresAt ? `until ${new Date(item.expiresAt).toLocaleString('en-IN', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}` : undefined,
      tone: item.status === 'granted' ? 'done' : 'info', href: `${role === 'doctor' ? '/doctor' : '/nurse/visit'}/${encodeURIComponent(id)}#health-id` })) });
  }

  tiles.push(tasks.tile);
  sections.push({ title: 'My open tasks', empty: 'No open tasks. Well done.', rows: tasks.rows });
  if (tasks.waiting.length) sections.push({ title: 'Waiting on others', empty: '', rows: tasks.waiting });
  return { role, day, tiles, now: now.slice(0, 8), sections };
}
