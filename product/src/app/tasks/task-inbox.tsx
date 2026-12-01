'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { parseTaskCommand, type TaskRecipient } from '@/domain/task-routing';
import { useLive } from '@/lib/client/use-live';
import { useStaffUser } from '@/components/StaffGate';
import MicButton from '@/components/MicButton';
import type { LanguageInfo } from '@/lib/client/api';
import styles from './task-inbox.module.css';

type Task = { id: string; encounterId: string; sender: { id: string; name: string; role: string }; recipient: { id: string; name: string; role: string }; title: string; message: string; transcript: string; source: 'manual' | 'workflow'; priority: 'normal' | 'urgent'; status: 'sent' | 'acknowledged' | 'completed' | 'cancelled'; createdAt: string; };
// Staff requests are in English; the shared mic button ends listening after a pause, so nobody has to click the box.
const english: Pick<LanguageInfo, 'code' | 'bcp47' | 'speech'> = { code: 'en', bcp47: 'en-IN', speech: { serverStt: false, serverTts: false } };

function formatDate(value: string) { return new Date(value).toLocaleString('en-IN', { dateStyle: 'medium', timeStyle: 'short' }); }

export default function TaskInbox({ initialVisit }: { initialVisit?: string }) {
  const user = useStaffUser();
  const [view, setView] = useState<'inbox' | 'sent'>('inbox');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [recipients, setRecipients] = useState<TaskRecipient[]>([]);
  const [command, setCommand] = useState('');
  const [caseId, setCaseId] = useState(initialVisit ?? '');
  const [selectedRecipient, setSelectedRecipient] = useState('');
  const [priority, setPriority] = useState<'normal' | 'urgent'>('normal');
  const [listError, setListError] = useState('');
  const [sendError, setSendError] = useState('');
  const [sending, setSending] = useState(false);
  const [speechMessage, setSpeechMessage] = useState('');
  const sendingRef = useRef(false);
  const pendingAction = useRef<{ signature: string; id: string } | null>(null);
  const priorityFromWords = useRef(false);

  const load = useCallback(async () => {
    try {
      const [taskResponse, peopleResponse] = await Promise.all([fetch(`/api/tasks?view=${view}`, { cache: 'no-store' }), fetch('/api/tasks?view=recipients', { cache: 'no-store' })]);
      if (!taskResponse.ok || !peopleResponse.ok) throw new Error('Could not load the task inbox.');
      const taskBody = await taskResponse.json() as { tasks: Task[] };
      const peopleBody = await peopleResponse.json() as { recipients: TaskRecipient[] };
      setTasks(taskBody.tasks); setRecipients(peopleBody.recipients); setListError('');
    } catch (error) { setListError(error instanceof Error ? error.message : 'Could not load tasks.'); }
  }, [view]);
  useEffect(() => { void load(); }, [load]);
  useLive(['tasks'], load, { enabled: Boolean(user) });

  const parsed = useMemo(() => parseTaskCommand(command, recipients), [command, recipients]);
  // The fields below are the source of truth: the words fill them, and the sender can still change any of them.
  // Re-evaluate after the staff list arrives too: a person can start typing while that request is pending.
  const chosen = recipients.find(item => item.id === selectedRecipient)
    ?? (parsed.status === 'ready' ? parsed.recipient : undefined);
  const previewMessage = command.trim() ? parsed.message : '';
  const previewTitle = parsed.title;
  const previewCase = caseId.trim();

  /** Typed or spoken words fill the case, the recipient and the priority where they name them. */
  function fillFromWords(text: string) {
    setCommand(text);
    const words = parseTaskCommand(text, recipients);
    if (words.encounterId) setCaseId(words.encounterId);
    setSelectedRecipient(''); // a changed request must never retain a previous addressee silently
    // Urgency the words set follows the words; urgency the sender chose in the field is never silently lowered.
    if (words.priority === 'urgent') { setPriority('urgent'); priorityFromWords.current = true; }
    else if (priorityFromWords.current) { setPriority('normal'); priorityFromWords.current = false; }
    setSendError('');
  }

  async function sendTask() {
    if (sendingRef.current) return;
    setSendError('');
    if (!chosen) { setSendError('Choose an exact staff recipient. Pakka will not guess one.'); return; }
    if (!previewCase) { setSendError('Link the task to an existing visit, for example SYN-IPD-001.'); return; }
    if (!previewMessage) { setSendError('Add a message for the recipient.'); return; }
    sendingRef.current = true; setSending(true);
    const signature = JSON.stringify([command, previewCase, chosen.id, previewMessage, priority]);
    if (pendingAction.current?.signature !== signature) pendingAction.current = { signature, id: crypto.randomUUID() };
    try {
      const response = await fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        actionId: pendingAction.current.id, confirmed: true, encounterId: previewCase, recipientId: chosen.id, title: previewTitle, message: previewMessage, transcript: command, priority,
      }) });
      const body = await response.json() as { task?: Task; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Could not send the task.');
      pendingAction.current = null;
      setCommand(''); setCaseId(initialVisit ?? ''); setSelectedRecipient(''); setPriority('normal'); priorityFromWords.current = false; setSpeechMessage('Task sent and added to the recipient’s inbox.'); await load();
    } catch (error) { setSendError(error instanceof Error ? error.message : 'Could not send the task.'); }
    finally { sendingRef.current = false; setSending(false); }
  }

  async function updateTask(id: string, status: 'acknowledged' | 'completed' | 'cancelled') {
    const reason = status === 'cancelled' ? window.prompt('Why is this task being cancelled?') ?? '' : undefined;
    if (status === 'cancelled' && (!reason || !reason.trim())) return;
    try {
      const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status, reason }) });
      if (!response.ok) { const body = await response.json().catch(() => ({})) as { error?: string }; throw new Error(body.error ?? 'Could not update the task.'); }
      await load();
    } catch (error) { setListError(error instanceof Error ? error.message : 'Could not update the task. Try again.'); }
  }

  return <div className={styles.workspace}>
    <section className={styles.composer} aria-labelledby="task-compose-heading">
      <h2 id="task-compose-heading">Tell Pakka who should handle it</h2>
      <p className={styles.hint}>Example: “Send the missing stent detail question to Nurse Ravi.” Pakka shows the exact recipient and message before sending.</p>
      <label className={styles.label}>Voice command or typed request
        <textarea className={styles.textarea} value={command} onChange={event => fillFromWords(event.target.value)} placeholder="Send the missing stent detail to Nurse Ravi" />
      </label>
      <div className={styles.row}>
        <label className={styles.label}>Case / visit ID
          <input className={styles.input} value={caseId} onChange={event => setCaseId(event.target.value)} placeholder="SYN-IPD-001" />
        </label>
        <label className={styles.label}>Exact recipient
          <select className={styles.select} value={chosen?.id ?? ''} onChange={event => setSelectedRecipient(event.target.value)}>
            <option value="">Choose if needed</option>{recipients.map(person => <option key={person.id} value={person.id}>{person.name} · {person.role}</option>)}
          </select>
        </label>
        <label className={styles.label}>Priority
          <select className={styles.select} value={priority} onChange={event => { priorityFromWords.current = false; setPriority(event.target.value as 'normal' | 'urgent'); }}><option value="normal">Normal</option><option value="urgent">Urgent</option></select>
        </label>
      </div>
      <div className={styles.actions}>
        <MicButton language={english} disabled={sending}
          labels={{ speak: 'Speak request', stop: 'Stop', listening: 'Listening…', micUnavailable: 'Voice input is not available in this browser. Type the request instead.', notHeard: 'Not heard. Try again or type the request.' }}
          onTranscript={text => { fillFromWords(text); setSpeechMessage('Transcript captured. Check the filled fields before sending.'); }}
          onUnavailable={setSpeechMessage} onNotice={setSpeechMessage} />
      </div>
      {speechMessage && <p className={styles.small} role="status">{speechMessage}</p>}
      {parsed.status !== 'ready' && !chosen && command.trim() && <p className={styles.error} role="alert">{parsed.problem}</p>}
      {chosen && <div className={styles.preview} aria-live="polite"><strong>Review before sending</strong><p><b>To:</b> {chosen.name} · {chosen.role}</p><p><b>Case:</b> {previewCase || 'Add a visit ID above'}</p><p><b>Message:</b> {previewMessage}</p><div className={styles.actions}><button className={`${styles.button} accent-button`} type="button" onClick={() => void sendTask()} disabled={sending}>{sending ? 'Sending…' : 'Confirm and send task'}</button></div></div>}
      {sendError && <p className={styles.error} role="alert">{sendError}</p>}
    </section>

    <section aria-labelledby="task-list-heading">
      <div className={styles.tabs} role="tablist"><button className={`${styles.tab} ${view === 'inbox' ? styles.active : ''}`} role="tab" aria-selected={view === 'inbox'} onClick={() => setView('inbox')}>My inbox</button><button className={`${styles.tab} ${view === 'sent' ? styles.active : ''}`} role="tab" aria-selected={view === 'sent'} onClick={() => setView('sent')}>Sent by me</button></div>
      <h2 id="task-list-heading" className="visually-hidden">{view === 'inbox' ? 'My task inbox' : 'Tasks sent by me'}</h2>
      {listError && <p className={styles.error} role="alert">{listError}</p>}
      <div className={styles.list}>
        {!tasks.length && <div className={styles.empty}><p>No tasks here yet.</p><p className={styles.small}>A confirmed handoff will appear here without changing the clinical record automatically.</p></div>}
        {tasks.map(task => <article className={styles.taskCard} key={task.id}>
          <div className={styles.taskTop}><div><h3>{task.title}</h3><div className={styles.meta}><span className={`${styles.badge} ${styles[task.status]}`}>{task.status}</span>{task.source === 'workflow' && <span className={styles.badge}>Automatic next step</span>}<span className={styles.small}>{task.priority === 'urgent' ? 'Urgent · ' : ''}{task.encounterId}</span></div></div><span className={styles.small}>{formatDate(task.createdAt)}</span></div>
          <p className={styles.taskMessage}>{task.message}</p>
          <p className={styles.small}>{view === 'inbox' ? `From ${task.sender.name} · ${task.sender.role}` : `To ${task.recipient.name} · ${task.recipient.role}`}</p>
          <div className={styles.taskActions}>{view === 'inbox' && task.status === 'sent' && <button className={styles.secondary} type="button" onClick={() => void updateTask(task.id, 'acknowledged')}>Acknowledge</button>}{view === 'inbox' && ['sent', 'acknowledged'].includes(task.status) && <button className={styles.button} type="button" onClick={() => void updateTask(task.id, 'completed')}>Mark complete</button>}{view === 'sent' && ['sent', 'acknowledged'].includes(task.status) && <button className={`${styles.secondary} ${styles.danger}`} type="button" onClick={() => void updateTask(task.id, 'cancelled')}>Cancel task</button>}</div>
        </article>)}
      </div>
    </section>
  </div>;
}
