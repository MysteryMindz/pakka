// More things the staff assistant understands without an AI, beyond tasks, vitals, assignments and pages:
// "what's on my plate", "any urgent alerts", "where is Sunita Sharma", "which patients have SpO2 below 92",
// a spoken shift handover, reminders, calling a token, and the claim-desk questions it must not answer by voice.
// Each skill reads the record and prepares at most a card; nothing here changes data.
import { transliterate } from '../domain/staff-english';
import { parseVitals } from '../domain/vitals';
import { reminderMessage, reminderMinutes } from '../domain/spoken';
import type { SessionUser } from './auth-store';
import { demoService } from './demo';
import { registrationService } from './registration-demo';
import { indiaDay } from './registration-service';
import { taskStore } from './task-store';
import { vitalsService } from './vitals-http';
import { doctorWorklist, type WorklistRow } from './worklist';

export type SkillProposal = Record<string, unknown> & { kind: string };
export interface SkillResult { reply: string; actions: SkillProposal[]; final?: boolean }

const CLINICAL = ['nurse', 'doctor', 'admin'];
const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;

function todaysRows(): WorklistRow[] {
  try { return doctorWorklist(registrationService(), demoService(), indiaDay(), vitalsService()); } catch { return []; }
}

/** The synthetic inpatient cases that exist (SYN-IPD-001 …), for searches and "did you mean". */
export function knownInpatientCases(): string[] {
  const found: string[] = [];
  for (let number = 1; number <= 30; number += 1) {
    const id = `SYN-IPD-${String(number).padStart(3, '0')}`;
    if (demoService().get(id)) found.push(id);
  }
  return found;
}

/** "IPD-007" was said but does not exist: the nearest cases that do, to ask "Did you mean …?" rather than guess. */
export function nearestCases(missing: string): string[] {
  const number = Number(missing.match(/(\d+)$/)?.[1] ?? NaN);
  if (!Number.isFinite(number)) return [];
  return knownInpatientCases().map(id => ({ id, distance: Math.abs(Number(id.slice(-3)) - number) }))
    .sort((a, b) => a.distance - b.distance).slice(0, 2).map(item => item.id.replace(/^SYN-/, ''));
}

// ---- What is on my plate ---------------------------------------------------------------------------------------

const MY_WORK = /\b(?:my|mere|mera|meri|en|enakku)\b.{0,25}\b(?:tasks?|kaam|work|velai|inbox|pending|to-?dos?)\b|\b(?:read|show|any|what(?:'s| is| are))\b.{0,12}\b(?:my|pending)\s+(?:tasks?|work)\b|\bon my plate\b|\bpending (?:tasks?|kaam)\b|मेरे.{0,10}(?:काम|टास्क)|என்.{0,10}(?:வேலை|பணி)/iu;
const ALERTS = /\b(?:urgent|safety|danger|any|new|pending)\s+alerts?\b|\balerts?\s+(?:hai|kya|hain|are there|pending)\b|\bkoi alert\b|अलर्ट|எச்சரிக்கை/iu;

export function myWork(user: SessionUser, text: string): SkillResult | null {
  const wantsTasks = MY_WORK.test(text);
  const wantsAlerts = ALERTS.test(text);
  if (!wantsTasks && !wantsAlerts) return null;
  const parts: string[] = [];
  if (wantsTasks) {
    const open = taskStore().list(user, 'inbox').filter(task => task.status === 'sent' || task.status === 'acknowledged');
    const due = (task: (typeof open)[number]) => task.dueAt ? new Date(task.dueAt).getTime() : Infinity;
    open.sort((a, b) => Number(b.priority === 'urgent') - Number(a.priority === 'urgent') || due(a) - due(b));
    if (!open.length) parts.push('You have no open tasks.');
    else {
      const urgent = open.filter(task => task.priority === 'urgent').length;
      parts.push(`You have ${plural(open.length, 'open task')}${urgent ? `, ${urgent} urgent` : ''}.`);
      open.slice(0, 3).forEach((task, index) => parts.push(`${index + 1}. ${task.priority === 'urgent' ? 'Urgent: ' : ''}${task.title} (${task.encounterId.replace(/^SYN-/, '')}, from ${task.sender.id === user.id ? 'you' : task.sender.name}${task.dueAt ? `, due ${new Date(task.dueAt).toLocaleTimeString('en-IN', { hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' })}` : ''}).`));
      if (open.length > 3) parts.push(`And ${plural(open.length - 3, 'more')} on the Tasks page.`);
    }
  }
  if (wantsAlerts) {
    if (!CLINICAL.includes(user.role)) parts.push('Safety alerts are for nurses and doctors.');
    else {
      const pending = registrationService().listSafetyAlerts().filter(alert => alert.status === 'pending');
      if (!pending.length) parts.push('No safety alerts are waiting.');
      else {
        parts.push(`${plural(pending.length, 'safety alert')} waiting.`);
        pending.slice(0, 2).forEach(alert => parts.push(`${alert.source === 'vitals' ? 'Urgent vitals' : 'Danger words'}${alert.encounterId ? ` on ${alert.encounterId.replace(/^SYN-/, '')}` : ' at registration'}: “${alert.exactText.slice(0, 120)}”.`));
      }
    }
  }
  const actions: SkillProposal[] = [];
  if (wantsTasks) actions.push({ kind: 'open', path: '/tasks' });
  else if (wantsAlerts && ['nurse', 'desk', 'admin'].includes(user.role)) actions.push({ kind: 'open', path: '/nurse' });
  return { reply: parts.join(' '), actions: actions.slice(0, 1), final: true };
}

// ---- Search --------------------------------------------------------------------------------------------------

const WHERE = /\b(?:where is|where'?s|kahan hai|kahaan hai|kidhar hai|kis (?:bed|room|kamre|kamra) (?:pe|par|mein|me) hai|enga irukkanga|enga irukaru)\b|कहाँ है|कहां है|எங்கே/iu;
const THRESHOLD = /\b(spo2|sp o2|oxygen|pulse|heart rate|temperature|temp|sugar|systolic|bp)\b\s*(?:is\s+)?(below|under|less than|lower than|above|over|more than|higher than|se kam|se zyada|se upar|se neeche)\s*(\d{2,3}(?:\.\d)?)/i;
const URGENT_CASES = /\b(?:urgent|critical|serious|sick(?:est)?)\s+(?:cases?|patients?|marij|mareez)\b|\baaj ke urgent\b|\bkaun (?:sa )?urgent\b|\bwho (?:is|are) urgent\b|गंभीर मरीज़?|அவசர நோயாளி/iu;
const WAITING = /\b(?:who is|who'?s|how many(?: people)?(?: are)?|kitne(?: log)?|kaun)\b.{0,15}\b(?:waiting|wait kar|queue mein|line mein)\b/i;

const KIND_OF: Record<string, string> = { spo2: 'spo2', 'sp o2': 'spo2', oxygen: 'spo2', pulse: 'pulse', 'heart rate': 'pulse', temperature: 'temperature', temp: 'temperature', sugar: 'sugar', systolic: 'bp', bp: 'bp' };
const NAME_OF: Record<string, string> = { spo2: 'SpO2', pulse: 'pulse', temperature: 'temperature', sugar: 'blood sugar', bp: 'systolic BP' };

function latestReadings(id: string) {
  try { return vitalsService().view(id, true).latest; } catch { return []; }
}

function label(row: { encounterId: string; token?: string; name?: string | null }) {
  return `${row.name ?? 'Patient'} (${row.token ?? row.encounterId.replace(/^SYN-/, '')})`;
}

export function search(user: SessionUser, text: string): SkillResult | null {
  const rows = todaysRows();
  const threshold = text.match(THRESHOLD);
  if (threshold) {
    if (!CLINICAL.includes(user.role)) return { reply: 'Vitals searches are for nurses and doctors.', actions: [], final: true };
    const kind = KIND_OF[threshold[1].toLowerCase()];
    const below = /below|under|less|lower|kam|neeche/i.test(threshold[2]);
    const limit = Number(threshold[3]);
    const cases = [...rows.map(row => ({ encounterId: row.encounterId, token: row.token, name: row.name })),
      ...knownInpatientCases().map(id => ({ encounterId: id, token: undefined, name: null }))];
    const hits = cases.flatMap(item => {
      const reading = latestReadings(item.encounterId).find(value => value.kind === kind);
      const value = reading ? Number(reading.value.split('/')[0]) : NaN;
      return Number.isFinite(value) && (below ? value < limit : value > limit) ? [`${label(item)}: ${reading!.value}${reading!.unit === '%' ? '%' : ` ${reading!.unit}`}`] : [];
    });
    return { reply: hits.length ? `${plural(hits.length, 'patient')} with ${NAME_OF[kind]} ${below ? 'below' : 'above'} ${limit}, from the latest saved readings: ${hits.slice(0, 5).join('; ')}.`
      : `No patient’s latest saved ${NAME_OF[kind]} is ${below ? 'below' : 'above'} ${limit}.`, actions: [], final: true };
  }
  if (URGENT_CASES.test(text)) {
    if (!CLINICAL.includes(user.role)) return { reply: 'Urgent-case lists are for nurses and doctors.', actions: [], final: true };
    const urgentVitals = rows.filter(row => row.vitals?.flag === 'urgent').map(row => `${label(row)}: urgent vitals`);
    const inpatient = knownInpatientCases().filter(id => latestReadings(id).some(reading => reading.flag === 'urgent')).map(id => `${id.replace(/^SYN-/, '')}: urgent vitals`);
    const alerts = registrationService().listSafetyAlerts().filter(alert => alert.status === 'pending')
      .map(alert => `${alert.encounterId ? alert.encounterId.replace(/^SYN-/, '') : 'a registration'}: ${alert.source === 'vitals' ? 'urgent vitals alert' : 'danger words'}`);
    const all = [...new Set([...urgentVitals, ...inpatient, ...alerts])];
    return { reply: all.length ? `Needing attention now: ${all.slice(0, 5).join('; ')}.` : 'Nothing is marked urgent right now.', actions: user.role !== 'doctor' ? [{ kind: 'open', path: '/nurse' }] : [], final: true };
  }
  if (WAITING.test(text)) {
    const waiting = rows.filter(row => row.status === 'waiting');
    const byDepartment = Object.entries(waiting.reduce<Record<string, number>>((all, row) => ({ ...all, [row.department]: (all[row.department] ?? 0) + 1 }), {}));
    return { reply: waiting.length ? `${plural(waiting.length, 'patient')} waiting: ${byDepartment.map(([department, count]) => `${count} in ${department}`).join(', ')}. Next: ${waiting.slice(0, 3).map(label).join(', ')}.`
      : 'No one is waiting right now.', actions: [], final: true };
  }
  if (WHERE.test(text)) {
    const wanted = text.replace(WHERE, ' ').replace(/\b(?:patient|the|is|bed|room|kis|pe|par|mein|hai|now|right now|abhi|please|madam|sir|ji|mr|mrs|ms)\b/giu, ' ')
      .replace(/[?.,!]/g, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
    // "Where is the pharmacy / the form": a place or a page, not a patient.
    if (wanted.length < 3 || /\b(?:form|page|tasks?|claim|desk|queue|board|pharmacy|lab|ward|toilet|room|opd|canteen|counter|billing)\b/i.test(wanted)) return null;
    const words = wanted.split(' ').filter(word => word.length >= 3);
    const matches = rows.filter(row => {
      // The name as registered, plus its English spelling, so "Sunita Sharma" finds सुनीता शर्मा.
      const names = [row.name, row.english?.name, row.name ? transliterate(row.name) : null].filter(Boolean).map(name => name!.toLowerCase());
      return names.some(name => words.every(word => name.includes(word)) || name.includes(wanted));
    });
    if (!matches.length) return { reply: `I can’t find “${wanted}” among today’s registered patients. Try the token number, for example GM-003.`, actions: [], final: true };
    return { reply: matches.slice(0, 3).map(row => `${label(row)}: ${row.department}, ${row.room}, ${row.status === 'waiting' ? 'waiting' : row.status === 'called' ? 'called in' : 'seen'}.`).join(' '),
      actions: [], final: true };
  }
  return null;
}

// ---- Handover -------------------------------------------------------------------------------------------------

const HANDOVER = /\bhand ?over\b|\bshift (?:summary|report|handover)\b|\bhandover bana(?:o| do|iye)\b|हैंडओवर|ஒப்படைப்பு/iu;

/** A spoken shift handover built only from the record: open tasks, unanswered alerts, urgent readings, open forms. */
export function handover(user: SessionUser, text: string): SkillResult | null {
  if (!HANDOVER.test(text)) return null;
  const lines: string[] = [`Handover from ${user.name}, ${new Date().toLocaleString('en-IN', { hour: 'numeric', minute: '2-digit', day: 'numeric', month: 'short', timeZone: 'Asia/Kolkata' })}.`];
  const inbox = taskStore().list(user, 'inbox').filter(task => task.status === 'sent' || task.status === 'acknowledged');
  const sent = taskStore().list(user, 'sent').filter(task => task.status === 'sent' || task.status === 'acknowledged');
  lines.push(inbox.length ? `Open for me: ${inbox.slice(0, 4).map(task => `${task.priority === 'urgent' ? 'URGENT ' : ''}${task.title} (${task.encounterId.replace(/^SYN-/, '')})`).join('; ')}.` : 'No open tasks for me.');
  if (sent.length) lines.push(`Waiting on others: ${sent.slice(0, 3).map(task => `${task.title} with ${task.recipient.name}`).join('; ')}.`);
  if (CLINICAL.includes(user.role)) {
    const alerts = registrationService().listSafetyAlerts().filter(alert => alert.status === 'pending');
    lines.push(alerts.length ? `${plural(alerts.length, 'safety alert')} not yet acknowledged.` : 'No safety alerts waiting.');
    const urgent = [...todaysRows().filter(row => row.vitals?.flag === 'urgent').map(row => label(row)),
      ...knownInpatientCases().filter(id => latestReadings(id).some(reading => reading.flag === 'urgent')).map(id => id.replace(/^SYN-/, ''))];
    if (urgent.length) lines.push(`Latest vitals urgent for: ${urgent.slice(0, 4).join(', ')}.`);
  }
  lines.push('Built from Pakka’s record only. Check it before you hand over.');
  return { reply: lines.join(' '), actions: [], final: true };
}

// ---- Reminders -------------------------------------------------------------------------------------------------

const REMINDER = /\bremind me\b|\bset a reminder\b|\breminder\b|\byaad dila(?:na|o|do|iye)?\b|याद दिला|நினைவூட்டு/iu;

export function reminder(text: string, visitId: string | null): SkillResult | null {
  if (!REMINDER.test(text)) return null;
  const minutes = reminderMinutes(text);
  if (!minutes) return { reply: 'When? For example: remind me in 30 minutes to recheck BP for IPD-002.', actions: [], final: true };
  const message = reminderMessage(text) || 'Check this case';
  if (!visitId) return { reply: `Which case is the reminder for? For example: “remind me in ${minutes} minutes to ${message.toLowerCase()} for IPD-002”.`, actions: [], final: true };
  return { reply: `Here is the reminder. Tap to set it: Pakka will say it in ${minutes} minute${minutes === 1 ? '' : 's'}.`, actions: [{ kind: 'reminder', visitId, message, dueInMinutes: minutes }] };
}

// ---- Calling a token -------------------------------------------------------------------------------------------

const CALL = /\b(?:call|bulao|bula lo|bulaiye|bula do|koopidu|kupidu)\b|बुलाओ|बुलाइए|கூப்பிடு|அழை/iu;

export function callToken(user: SessionUser, text: string): SkillResult | null {
  if (!CALL.test(text) || !/\b(?:token|next|agla|agle|[A-Z]{2,3}[\s-]*\d{1,3})\b|अगला|அடுத்த/iu.test(text)) return null;
  const today = registrationService().listForDay(indiaDay());
  if (!today.length) return { reply: 'No one is registered today, so there is no token to call.', actions: [], final: true };
  const departments = [...new Set(today.map(item => item.record.token.split('-')[0]))];
  // "GM-003", "GM 3", or "token 3" when only one department has that number.
  const coded = text.match(/\b([A-Z]{2,3})[\s-]*0*(\d{1,3})\b/);
  const numbered = text.match(/\btoken\s*(?:number\s*)?0*(\d{1,3})\b/i)?.[1];
  let department: string | null = null;
  let token: string | null = null;
  if (coded && departments.includes(coded[1])) { department = coded[1]; token = `${coded[1]}-${coded[2].padStart(3, '0')}`; }
  else if (numbered) {
    const matches = today.filter(item => Number(item.record.token.split('-')[1]) === Number(numbered));
    if (matches.length > 1) return { reply: `More than one department has token ${numbered}: ${matches.map(item => item.record.token).join(', ')}. Say which one.`, actions: [], final: true };
    if (!matches.length) return { reply: `There is no token ${numbered} today.`, actions: [], final: true };
    token = matches[0].record.token; department = token.split('-')[0];
  } else {
    const said = departments.find(code => new RegExp(`\\b${code}\\b`).test(text));
    const withWaiting = departments.filter(code => registrationService().queue(code).waiting.length);
    department = said ?? (withWaiting.length === 1 ? withWaiting[0] : null);
    if (!department) return { reply: withWaiting.length ? `Which department? Patients are waiting in ${withWaiting.join(', ')}.` : 'No one is waiting to be called.', actions: [], final: true };
  }
  const queue = registrationService().queue(department);
  const next = queue.waiting[0];
  if (!next) return { reply: `No one is waiting in ${department}.`, actions: [], final: true };
  if (token && token !== next.token) {
    const called = queue.called.some(item => item.token === token);
    return { reply: called ? `${token} has already been called.` : `${token} is not next. ${next.token} is next in line: say “call next ${department}”.`, actions: [], final: true };
  }
  void user;
  return { reply: `Tap to call ${next.token}. The token board will announce it.`, actions: [{ kind: 'call_next', departmentCode: department, expectedRevision: queue.revision, token: next.token, room: next.room }] };
}

// ---- Claim desk by voice: what it must not do ------------------------------------------------------------------

const MARK_DOCUMENT = /\b(?:mark|tick|set)\b.{0,40}\b(?:received|done|attached|uploaded|ready|complete)\b|\b(?:received|aa gaya|aa gayi|mil gaya|mil gayi)\b.{0,30}\b(?:summary|sticker|report|document|bill|file)\b|\b(?:summary|sticker|report|document|bill|file)\b.{0,30}\b(?:aa gaya|aa gayi|mil gaya|mil gayi|received)\b/i;

export function claimByVoice(user: SessionUser, text: string, visitId: string | null): SkillResult | null {
  if (!MARK_DOCUMENT.test(text)) return null;
  const open = ['desk', 'admin'].includes(user.role) && visitId && /IPD-/.test(visitId) ? [{ kind: 'open', path: `/desk/${encodeURIComponent(visitId)}` }] : [];
  return { reply: 'A document can’t be marked received by voice: the file has to be attached and reviewed on the claim desk, so a spoken mention never counts as evidence.'
    + (open.length ? ' Tap to open the claim desk.' : ''), actions: open, final: true };
}

// ---- Compound requests ----------------------------------------------------------------------------------------

/** What a single request asks for, so "BP 150 by 95 and tell the doctor" splits but "the stent and the label" does not. */
export function intentOf(text: string, vitalsWords: RegExp, taskWords: RegExp): 'vitals' | 'task' | 'reminder' | 'call' | 'open' | null {
  if (REMINDER.test(text)) return 'reminder';
  if (taskWords.test(text)) return 'task';
  if (vitalsWords.test(text) && /\d/.test(text) && parseVitals(text.replace(/\b(?:SYN[\s-]*)?(?:IPD|OPD)[\s-]*\d+\b/gi, ''), null).readings.length) return 'vitals';
  if (CALL.test(text)) return 'call';
  if (/\b(?:open|go to|show|take me|kholo|dikhao|le chalo)\b|खोलो|दिखाओ|திற|காட்டு/iu.test(text)) return 'open';
  return null;
}
