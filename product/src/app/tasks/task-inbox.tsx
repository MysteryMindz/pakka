'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';
import { parseTaskCommand, type TaskRecipient } from '@/domain/task-routing';
import { useLive } from '@/lib/client/use-live';
import { useStaffUser } from '@/components/StaffGate';
import styles from './task-inbox.module.css';

type Task = { id: string; encounterId: string; sender: { id: string; name: string; role: string }; recipient: { id: string; name: string; role: string }; title: string; message: string; transcript: string; source: 'manual' | 'workflow'; priority: 'normal' | 'urgent'; status: 'sent' | 'acknowledged' | 'completed' | 'cancelled'; createdAt: string; };
type Recognition = { lang: string; interimResults: boolean; start: () => void; stop: () => void; onresult: ((event: { results: ArrayLike<{ 0: { transcript: string } }> }) => void) | null; onerror: (() => void) | null; onend: (() => void) | null; };
type RecognitionConstructor = new () => Recognition;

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
  const [listening, setListening] = useState(false);
  const [speechMessage, setSpeechMessage] = useState('');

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
  const chosen = parsed.status === 'ready' ? parsed.recipient : recipients.find(item => item.id === selectedRecipient);
  const previewMessage = parsed.status === 'ready' ? parsed.message : command.trim();
  const previewTitle = parsed.status === 'ready' ? parsed.title : 'Staff task';
  const previewCase = (parsed.status === 'ready' && parsed.encounterId) || caseId.trim();

  function startVoice() {
    const speechWindow = window as unknown as { SpeechRecognition?: RecognitionConstructor; webkitSpeechRecognition?: RecognitionConstructor };
    const Constructor = speechWindow.SpeechRecognition ?? speechWindow.webkitSpeechRecognition;
    if (!Constructor) { setSpeechMessage('Voice input is not available in this browser. Type the request instead.'); return; }
    const recognition = new Constructor(); recognition.lang = 'en-IN'; recognition.interimResults = false;
    recognition.onresult = event => { const text = Array.from(event.results).map(result => result[0].transcript).join(' '); setCommand(text); setSpeechMessage('Transcript captured. Review it before sending.'); };
    recognition.onerror = () => { setListening(false); setSpeechMessage('Voice input failed. Type the request instead.'); };
    recognition.onend = () => setListening(false);
    setSpeechMessage('Listening…'); setListening(true); recognition.start();
  }

  async function sendTask() {
    setSendError('');
    if (!chosen) { setSendError('Choose an exact staff recipient. Pakka will not guess one.'); return; }
    if (!previewCase) { setSendError('Link the task to an existing visit, for example SYN-IPD-001.'); return; }
    if (!previewMessage) { setSendError('Add a message for the recipient.'); return; }
    setSending(true);
    try {
      const response = await fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
        actionId: crypto.randomUUID(), confirmed: true, encounterId: previewCase, recipientId: chosen.id, title: previewTitle, message: previewMessage, transcript: command, priority,
      }) });
      const body = await response.json() as { task?: Task; error?: string };
      if (!response.ok) throw new Error(body.error ?? 'Could not send the task.');
      setCommand(''); setCaseId(initialVisit ?? ''); setSelectedRecipient(''); setSpeechMessage('Task sent and added to the recipient’s inbox.'); await load();
    } catch (error) { setSendError(error instanceof Error ? error.message : 'Could not send the task.'); }
    finally { setSending(false); }
  }

  async function updateTask(id: string, status: 'acknowledged' | 'completed' | 'cancelled') {
    const reason = status === 'cancelled' ? window.prompt('Why is this task being cancelled?') ?? '' : undefined;
    if (status === 'cancelled' && (!reason || !reason.trim())) return;
    const response = await fetch(`/api/tasks/${encodeURIComponent(id)}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ status, reason }) });
    if (!response.ok) { const body = await response.json().catch(() => ({})) as { error?: string }; setListError(body.error ?? 'Could not update the task.'); return; }
    await load();
  }

  return <div className={styles.workspace}>
    <section className={styles.composer} aria-labelledby="task-compose-heading">
      <h2 id="task-compose-heading">Tell Pakka who should handle it</h2>
      <p className={styles.hint}>Example: “Send the missing stent detail question to Nurse Ravi.” Pakka shows the exact recipient and message before sending.</p>
      <label className={styles.label}>Voice command or typed request
        <textarea className={styles.textarea} value={command} onChange={event => setCommand(event.target.value)} placeholder="Send the missing stent detail to Nurse Ravi" />
      </label>
      <div className={styles.row}>
        <label className={styles.label}>Case / visit ID
          <input className={styles.input} value={caseId} onChange={event => setCaseId(event.target.value)} placeholder="SYN-IPD-001" />
        </label>
        <label className={styles.label}>Exact recipient
          <select className={styles.select} value={selectedRecipient} onChange={event => setSelectedRecipient(event.target.value)}>
            <option value="">Choose if needed</option>{recipients.map(person => <option key={person.id} value={person.id}>{person.name} · {person.role}</option>)}
          </select>
        </label>
        <label className={styles.label}>Priority
          <select className={styles.select} value={priority} onChange={event => setPriority(event.target.value as 'normal' | 'urgent')}><option value="normal">Normal</option><option value="urgent">Urgent</option></select>
        </label>
      </div>
      <div className={styles.actions}>
        <button className={styles.secondary} type="button" onClick={startVoice} disabled={listening}>{listening ? 'Listening…' : '🎙 Speak request'}</button>
      </div>
      {speechMessage && <p className={styles.small} role="status">{speechMessage}</p>}
      {(parsed.status !== 'ready' || !chosen) && command.trim() && <p className={styles.error} role="alert">{parsed.message}</p>}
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
