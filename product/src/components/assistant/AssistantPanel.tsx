'use client';

// Pakka assistant on every staff screen: speak or type a request. The answer comes from the case record; pages open by
// themselves; anything that changes data is a prepared card that takes one tap, through the normal APIs and checks.
import { usePathname, useRouter } from 'next/navigation';
import { useEffect, useRef, useState } from 'react';
import MicButton from '@/components/MicButton';
import { useLanguage } from '@/lib/client/use-language';
import { speak, unlockAudio } from '@/lib/client/speak';
import styles from './assistant.module.css';

type Action =
  | { kind: 'open'; path: string; label: string }
  | { kind: 'task'; visitId: string; recipient: { id: string; name: string; role: string }; title: string; message: string; priority: 'normal' | 'urgent'; label: string }
  | { kind: 'assign'; visitId: string; role: 'doctor' | 'desk'; user: { id: string; name: string }; label: string }
  | { kind: 'vitals'; visitId: string; exactText: string; readings: unknown[]; urgent: boolean; label: string };
interface Reply { reply: string; actions: Action[]; provider: string }
type CardState = 'ready' | 'busy' | 'done' | 'failed';

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const examples = ['What is missing on IPD-001?', 'Open the admission form for IPD-002', 'Send the missing stent detail for IPD-001 to the nurse, urgent',
  'BP 150 by 95, pulse 112 for IPD-002', 'Assign this case to me'];

export default function AssistantPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const { info } = useLanguage();
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [reply, setReply] = useState<Reply | null>(null);
  const [cards, setCards] = useState<Record<number, { state: CardState; note: string }>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLTextAreaElement>(null);
  const asking = useRef(false);
  const running = useRef(new Set<number>());
  const actionIds = useRef<Record<number, string>>({});
  const actionBusy = Object.values(cards).some(card => card.state === 'busy');

  useEffect(() => { if (open) input.current?.focus(); }, [open]);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setOpen(false); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  async function ask(words: string) {
    const request = words.trim();
    if (!request || asking.current || actionBusy) return;
    asking.current = true;
    unlockAudio();
    setBusy(true); setError(''); setReply(null); setCards({}); setAsked(request); setText('');
    actionIds.current = {};
    try {
      const response = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: request, path: pathname }) });
      const body = await response.json() as Reply & { error?: string };
      if (!response.ok) throw new Error(body.error || 'The assistant could not answer.');
      setReply(body);
      if (info) void speak(body.reply, info);
      // Opening a page changes nothing, so it happens straight away when it is the only action.
      if (body.actions.length === 1 && body.actions[0].kind === 'open') router.push(body.actions[0].path);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The assistant could not answer.');
      setText(current => current || request);
    } finally { asking.current = false; setBusy(false); }
  }

  async function run(action: Action, index: number) {
    if (running.current.has(index) || cards[index]?.state === 'done') return;
    running.current.add(index);
    const actionId = actionIds.current[index] ??= newId();
    setCards(previous => ({ ...previous, [index]: { state: 'busy', note: '' } }));
    try {
      if (action.kind === 'open') { router.push(action.path); setCards(previous => ({ ...previous, [index]: { state: 'done', note: 'Opened.' } })); return; }
      // Vitals go through the same save as the nurse's screen: the readings must still match the words.
      const response = action.kind === 'vitals'
        ? await fetch(`/api/visits/${encodeURIComponent(action.visitId)}/vitals`, { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ exactText: action.exactText, readings: action.readings, actionId }) })
        : action.kind === 'task'
        ? await fetch('/api/tasks', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({
          encounterId: action.visitId, recipientId: action.recipient.id, title: action.title, message: action.message, transcript: asked,
          priority: action.priority, confirmed: true, actionId }) })
        : await fetch(`/api/visits/${encodeURIComponent(action.visitId)}/care-team`, { method: 'POST', headers: { 'content-type': 'application/json' },
          body: JSON.stringify({ role: action.role, userId: action.user.id }) });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || 'That could not be done.');
      setCards(previous => ({ ...previous, [index]: { state: 'done', note: action.kind === 'task' ? `Sent to ${action.recipient.name}.` : action.kind === 'vitals'
        ? (action.urgent ? 'Saved. The nurse and doctor were alerted.' : 'Saved.') : 'Assigned.' } }));
      router.refresh();
    } catch (problem) {
      setCards(previous => ({ ...previous, [index]: { state: 'failed', note: problem instanceof Error ? problem.message : 'That could not be done.' } }));
    } finally { running.current.delete(index); }
  }

  return <>
    <button type="button" className={`accent-button ${styles.launcher}`} aria-expanded={open} aria-controls="pakka-assistant" onClick={() => setOpen(value => !value)}>
      <span aria-hidden="true">✦</span> {open ? 'Close assistant' : 'Pakka assistant'}
    </button>
    {open && <section id="pakka-assistant" className={styles.panel} role="dialog" aria-label="Pakka assistant" data-testid="assistant">
      <header className={styles.head}>
        <div><strong>Pakka assistant</strong><p>Ask, or tell it what to do: send a task, save vitals, assign a case, open a page. You tap to confirm anything that changes a record.</p></div>
        <button type="button" className={styles.close} aria-label="Close assistant" onClick={() => setOpen(false)}>×</button>
      </header>

      <div className={styles.body}>
        {!reply && !busy && <div className={styles.examples}>
          <p>Try:</p>
          {examples.map(example => <button key={example} type="button" disabled={actionBusy} onClick={() => void ask(example)}>“{example}”</button>)}
        </div>}
        {asked && <p className={styles.you}><span>You</span>“{asked}”</p>}
        {busy && <p className={styles.thinking} role="status">Working on it…</p>}
        {error && <p className={styles.error} role="alert">{error}</p>}
        {reply && !busy && <div className={styles.answer} data-testid="assistant-reply">
          <p>{reply.reply}</p>
          {reply.actions.map((action, index) => {
            const card = cards[index];
            return <div key={index} className={styles.card} data-testid="assistant-action">
              <p>{action.label}</p>
              {card?.state === 'done' ? <p className={styles.done} role="status">✓ {card.note}</p>
                : <div className={styles.cardButtons}>
                  <button type="button" className="accent-button" disabled={card?.state === 'busy'} onClick={() => void run(action, index)}>
                    {action.kind === 'open' ? 'Open' : action.kind === 'task' ? 'Send task' : action.kind === 'vitals' ? 'Save vitals' : 'Assign'}</button>
                  {card?.state === 'failed' && <span className={styles.error} role="alert">{card.note}</span>}
                </div>}
            </div>;
          })}
          <p className={styles.small}>{reply.provider === 'rules' ? 'Answered by Pakka’s rules.' : `Prepared with AI (${reply.provider}); checked by Pakka.`}</p>
        </div>}
      </div>

      <form className={styles.compose} onSubmit={event => { event.preventDefault(); void ask(text); }}>
        <label htmlFor="assistant-text" className="visually-hidden">Your request</label>
        <textarea id="assistant-text" ref={input} rows={2} maxLength={500} value={text} placeholder="Say or type a request…" onChange={event => setText(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void ask(text); } }} />
        <div className={styles.composeButtons}>
          {info && <MicButton language={info} disabled={busy || actionBusy} labels={{ speak: 'Speak', stop: 'Stop', listening: 'Listening…', preparing: 'Preparing microphone…', micUnavailable: 'Microphone not available: type instead.', notHeard: 'Not heard. Try again.' }}
            onTranscript={words => void ask(words)} onUnavailable={message => setError(message)} onNotice={message => setError(message)} />}
          <button type="submit" className="secondary-button" disabled={busy || actionBusy || !text.trim()}>Ask</button>
        </div>
      </form>
    </section>}
  </>;
}
