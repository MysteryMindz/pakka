'use client';

// Pakka assistant on every staff screen: speak or type a request. The answer comes from the case record; pages open by
// themselves; anything that changes data is a prepared card. Hands-free, Pakka reads the card back and listens once for
// "yes" or "no" (haan / nahi, சரி / வேண்டாம்) — a spoken yes is the same explicit confirmation as the tap, through
// the normal APIs and checks. Alt+P opens it and starts listening from anywhere; talking over Pakka stops it.
import { usePathname, useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import MicButton from '@/components/MicButton';
import type { LanguageCode } from '@/domain/languages';
import { spokenConfirmation } from '@/domain/spoken';
import { watchForBargeIn, type BargeInWatch } from '@/lib/client/barge-in';
import { speak, stopSpeaking, unlockAudio, waitUntilSilent } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';
import styles from './assistant.module.css';

type Action =
  | { kind: 'open'; path: string; label: string }
  | { kind: 'task'; visitId: string; recipient: { id: string; name: string; role: string }; title: string; message: string; priority: 'normal' | 'urgent'; label: string }
  | { kind: 'assign'; visitId: string; role: 'doctor' | 'desk'; user: { id: string; name: string }; label: string }
  | { kind: 'vitals'; visitId: string; exactText: string; readings: unknown[]; urgent: boolean; label: string }
  | { kind: 'reminder'; visitId: string; message: string; dueInMinutes: number; label: string }
  | { kind: 'call_next'; departmentCode: string; expectedRevision: number; token: string; room: string; label: string };
interface Reply { reply: string; actions: Action[]; provider: string; memory: { visitId: string | null }; logId?: string }
type CardState = 'ready' | 'busy' | 'done' | 'failed' | 'cancelled';
type Via = 'voice' | 'tap';

const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);
const examples = ['What is missing on IPD-001?', 'Read my tasks', 'BP 150 by 95 for IPD-002 and tell the doctor', 'Remind me in 30 minutes to recheck BP for IPD-002',
  'Where is Sunita Sharma?', 'Handover bana do'];
const BUTTON: Record<Action['kind'], string> = { open: 'Open', task: 'Send task', vitals: 'Save vitals', assign: 'Assign', reminder: 'Set reminder', call_next: 'Call token' };
/** What Pakka asks after reading a card back, in the language the person spoke. */
const ASK_YES: Record<string, string> = {
  en: 'Say yes to confirm, or no to cancel.',
  hi: 'Haan bolein to ho jayega, nahi bolein to cancel.',
  ta: 'சரி என்றால் செய்கிறேன், வேண்டாம் என்றால் ரத்து.',
};
const LANG_LABEL: Record<string, string> = { en: 'EN', hi: 'हि', ta: 'த' };

/**
 * What Pakka says aloud when reading a card back: a few words, not the whole card (the card is on screen). A long
 * read-back made people wait 20+ seconds before Pakka listened for "haan".
 */
function spokenCard(action: Action): string {
  const where = (id: string) => id.replace(/^SYN-/, '');
  switch (action.kind) {
    case 'vitals': return `save ${action.exactText} for ${where(action.visitId)}${action.urgent ? ', urgent' : ''}`;
    case 'task': return `message ${action.recipient.name}${action.priority === 'urgent' ? ', urgent' : ''}`;
    case 'reminder': return `remind you in ${action.dueInMinutes} minute${action.dueInMinutes === 1 ? '' : 's'}`;
    case 'assign': return `assign ${where(action.visitId)} to ${action.user.name}`;
    case 'call_next': return `call token ${action.token}`;
    default: return action.label;
  }
}
const LANG_KEY = 'pakka-assistant-language';

export default function AssistantPanel() {
  const router = useRouter();
  const pathname = usePathname();
  const { info: uiInfo, languages } = useLanguage();
  const [voiceCode, setVoiceCode] = useState<LanguageCode | null>(null);
  const info = languages.find(language => language.code === voiceCode) ?? uiInfo;
  const [open, setOpen] = useState(false);
  const [text, setText] = useState('');
  const [asked, setAsked] = useState('');
  const [reply, setReply] = useState<Reply | null>(null);
  const [cards, setCards] = useState<Record<number, { state: CardState; note: string }>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [listenToken, setListenToken] = useState(0);
  const [awaitingYes, setAwaitingYes] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const input = useRef<HTMLTextAreaElement>(null);
  const asking = useRef(false);
  const running = useRef(new Set<number>());
  const actionIds = useRef<Record<number, string>>({});
  const memory = useRef<{ visitId: string | null; reply: string | null; last: Action[] }>({ visitId: null, reply: null, last: [] });
  const askedAt = useRef(0);
  const bargeIn = useRef<BargeInWatch | null>(null);
  const openedByAssistant = useRef(false);
  const actionBusy = Object.values(cards).some(card => card.state === 'busy');

  useEffect(() => {
    try { const saved = window.localStorage.getItem(LANG_KEY); if (saved === 'en' || saved === 'hi' || saved === 'ta') setVoiceCode(saved); } catch { /* private mode */ }
  }, []);
  useEffect(() => { if (open) input.current?.focus(); }, [open]);

  const listen = useCallback(() => { unlockAudio(); setOpen(true); setListenToken(value => value + 1); }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { stopSpeaking(); bargeIn.current?.stop(); setOpen(false); }
      // Alt+P: talk to Pakka from any staff screen, hands still free of the mouse.
      if (event.altKey && !event.ctrlKey && !event.metaKey && (event.key === 'p' || event.key === 'P' || event.code === 'KeyP')) { event.preventDefault(); listen(); }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [listen]);

  // Another patient's page opened by hand: "that case" now means the page, not the conversation.
  useEffect(() => {
    if (openedByAssistant.current) { openedByAssistant.current = false; return; }
    const pageCase = pathname?.match(/\/((?:SYN-)?(?:OPD|IPD)-[A-Za-z0-9-]+)/)?.[1] ?? null;
    if (pageCase && pageCase !== memory.current.visitId) memory.current = { visitId: null, reply: null, last: [] };
  }, [pathname]);
  useEffect(() => () => { bargeIn.current?.stop(); }, []);

  function chooseVoice(code: LanguageCode) {
    setVoiceCode(code);
    try { window.localStorage.setItem(LANG_KEY, code); } catch { /* private mode */ }
  }

  /** Reads `words` out; talking over Pakka stops it and starts listening. Then, if asked, listens for the answer. */
  async function sayThenListen(words: string, thenListen: boolean) {
    if (!info) return;
    bargeIn.current?.stop();
    setSpeaking(true);
    const spoken = speak(words, info);
    let interrupted = false;
    let finished = false;
    // The barge-in microphone starts beside the read-back, never in front of it (a slow or refused microphone must not
    // hold up the read-back or the listening that follows).
    void watchForBargeIn(() => { interrupted = true; stopSpeaking(); setSpeaking(false); setListenToken(value => value + 1); })
      .then(watch => { if (finished) watch.stop(); else bargeIn.current = watch; });
    const result = await spoken;
    if (result === 'server' || result === 'browser') await waitUntilSilent();
    finished = true;
    bargeIn.current?.stop();
    setSpeaking(false);
    // Listen for the yes or no even when the read-back could not be played (no speakers, no voice, audio blocked): the
    // cards are on screen, so hands-free confirmation must not silently stop. Not after an interruption or a cancel.
    if (thenListen && !interrupted && result !== 'cancelled') setListenToken(value => value + 1);
  }

  function report(index: number, action: Action, via: Via, ok: boolean, logId = reply?.logId) {
    if (!logId || action.kind === 'open') return;
    void fetch('/api/voice-log/outcome', { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ logId, kind: action.kind, via, ok, ms: Date.now() - askedAt.current }) }).catch(() => undefined);
    void index;
  }

  async function ask(words: string, how: Via | 'typed' = 'typed') {
    const request = words.trim();
    if (!request || asking.current || actionBusy) return;
    asking.current = true;
    unlockAudio(); stopSpeaking(); bargeIn.current?.stop();
    askedAt.current = Date.now();
    setBusy(true); setError(''); setReply(null); setCards({}); setAsked(request); setText(''); setAwaitingYes(false);
    actionIds.current = {};
    try {
      const response = await fetch('/api/assistant', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ text: request, path: pathname, memory: memory.current, input: how === 'voice' ? 'voice' : 'typed', language: info?.code ?? 'en' }) });
      const body = await response.json() as Reply & { error?: string };
      if (!response.ok) throw new Error(body.error || 'The assistant could not answer.');
      setReply(body);
      memory.current = { visitId: body.memory?.visitId ?? null, reply: body.reply, last: body.actions };
      const confirmable = body.actions.filter(action => action.kind !== 'open');
      // Opening a page changes nothing, so it happens straight away when it is the only action.
      if (body.actions.length === 1 && body.actions[0].kind === 'open') { openedByAssistant.current = true; router.push(body.actions[0].path); }
      // Spoken requests get a spoken read-back and one listen for yes or no; typed ones wait for a tap.
      if (how === 'voice' && confirmable.length) {
        setAwaitingYes(true);
        const list = confirmable.map(spokenCard);
        const summary = list.length > 1 ? `${list.slice(0, -1).join(', ')}, and ${list.at(-1)}` : list[0];
        void sayThenListen(`${summary.charAt(0).toUpperCase()}${summary.slice(1)}. ${ASK_YES[info?.code ?? 'en'] ?? ASK_YES.en}`, true);
      } else void sayThenListen(body.reply, false);
    } catch (problem) {
      setError(problem instanceof Error ? problem.message : 'The assistant could not answer.');
      setText(current => current || request);
    } finally { asking.current = false; setBusy(false); }
  }

  async function run(action: Action, index: number, via: Via): Promise<boolean> {
    if (running.current.has(index) || ['done', 'cancelled'].includes(cards[index]?.state ?? '')) return false;
    running.current.add(index);
    const actionId = actionIds.current[index] ??= newId();
    setCards(previous => ({ ...previous, [index]: { state: 'busy', note: '' } }));
    const json = (url: string, body: unknown) => fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    try {
      if (action.kind === 'open') { openedByAssistant.current = true; router.push(action.path); setCards(previous => ({ ...previous, [index]: { state: 'done', note: 'Opened.' } })); return true; }
      // Every card goes through the same save as its own screen, with the same checks.
      const response = action.kind === 'vitals'
        ? await json(`/api/visits/${encodeURIComponent(action.visitId)}/vitals`, { exactText: action.exactText, readings: action.readings, actionId })
        : action.kind === 'task'
        ? await json('/api/tasks', { encounterId: action.visitId, recipientId: action.recipient.id, title: action.title, message: action.message, transcript: asked,
          priority: action.priority, confirmed: true, actionId })
        : action.kind === 'reminder'
        ? await json('/api/tasks', { encounterId: action.visitId, recipientId: 'me', title: action.message.slice(0, 100), message: action.message, transcript: asked,
          priority: 'normal', confirmed: true, actionId, dueInMinutes: action.dueInMinutes })
        : action.kind === 'call_next'
        ? await json('/api/queue/call-next', { departmentCode: action.departmentCode, expectedRevision: action.expectedRevision, actionId })
        : await json(`/api/visits/${encodeURIComponent(action.visitId)}/care-team`, { role: action.role, userId: action.user.id });
      const body = await response.json().catch(() => ({})) as { error?: string };
      if (!response.ok) throw new Error(body.error || 'That could not be done.');
      const note = action.kind === 'task' ? `Sent to ${action.recipient.name}.` : action.kind === 'vitals' ? (action.urgent ? 'Saved. The nurse and doctor were alerted.' : 'Saved.')
        : action.kind === 'reminder' ? `Reminder set. Pakka will say it in ${action.dueInMinutes} minute${action.dueInMinutes === 1 ? '' : 's'}.` : action.kind === 'call_next' ? `${action.token} called.` : 'Assigned.';
      setCards(previous => ({ ...previous, [index]: { state: 'done', note: `${note}${via === 'voice' ? ' (confirmed by voice)' : ''}` } }));
      report(index, action, via, true);
      router.refresh();
      return true;
    } catch (problem) {
      setCards(previous => ({ ...previous, [index]: { state: 'failed', note: problem instanceof Error ? problem.message : 'That could not be done.' } }));
      report(index, action, via, false);
      return false;
    } finally { running.current.delete(index); }
  }

  async function heard(words: string) {
    // A yes or no to the cards just read back; anything else is a new request (with the conversation remembered).
    const answer = awaitingYes ? spokenConfirmation(words) : null;
    if (answer && reply) {
      setAwaitingYes(false);
      setAsked(words);
      const pending = reply.actions.map((action, index) => ({ action, index })).filter(({ action, index }) => action.kind !== 'open' && !['done', 'cancelled'].includes(cards[index]?.state ?? ''));
      if (answer === 'no') {
        setCards(previous => ({ ...previous, ...Object.fromEntries(pending.map(({ index }) => [index, { state: 'cancelled' as const, note: 'Cancelled. Nothing was changed.' }])) }));
        memory.current.last = [];
        void sayThenListen(info?.code === 'hi' ? 'Theek hai, cancel kar diya.' : info?.code === 'ta' ? 'சரி, ரத்து செய்தேன்.' : 'Cancelled. Nothing was changed.', false);
        return;
      }
      const results = await Promise.all(pending.map(({ action, index }) => run(action, index, 'voice')));
      const ok = results.filter(Boolean).length;
      void sayThenListen(ok === results.length ? (info?.code === 'hi' ? 'Ho gaya.' : info?.code === 'ta' ? 'முடிந்தது.' : 'Done.') : `${ok} of ${results.length} done. Check the screen.`, false);
      return;
    }
    void ask(words, 'voice');
  }

  return <>
    <button type="button" className={`accent-button ${styles.launcher}`} aria-expanded={open} aria-controls="pakka-assistant" onClick={() => setOpen(value => !value)} title="Alt+P: talk to Pakka">
      <span aria-hidden="true">✦</span> {open ? 'Close assistant' : 'Pakka assistant'}
    </button>
    {open && <section id="pakka-assistant" className={styles.panel} role="dialog" aria-label="Pakka assistant" data-testid="assistant">
      <header className={styles.head}>
        <div><strong>Pakka assistant</strong><p>Speak or type. Say yes or tap to confirm anything that changes a record. <kbd>Alt</kbd>+<kbd>P</kbd> talks from any screen.</p></div>
        <button type="button" className={styles.close} aria-label="Close assistant" onClick={() => { stopSpeaking(); bargeIn.current?.stop(); setOpen(false); }}>×</button>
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
            return <div key={index} className={`${styles.card} ${card?.state === 'cancelled' ? styles.cardCancelled : ''}`} data-testid="assistant-action">
              <p>{action.label}</p>
              {card?.state === 'done' || card?.state === 'cancelled' ? <p className={card.state === 'done' ? styles.done : styles.small} role="status">{card.state === 'done' ? '✓ ' : ''}{card.note}</p>
                : <div className={styles.cardButtons}>
                  <button type="button" className="accent-button" disabled={card?.state === 'busy'} onClick={() => { setAwaitingYes(false); void run(action, index, 'tap'); }}>{BUTTON[action.kind]}</button>
                  {card?.state === 'failed' && <span className={styles.error} role="alert">{card.note}</span>}
                </div>}
            </div>;
          })}
          {awaitingYes && <p className={styles.listenHint} role="status">🎙 Say <strong>yes</strong> / <strong>haan</strong> / <strong>சரி</strong> to confirm, or <strong>no</strong> to cancel.</p>}
          <p className={styles.small}>{reply.provider === 'rules' ? 'Answered by Pakka’s rules.' : `Prepared with AI (${reply.provider}); checked by Pakka.`} Follow up: “make it urgent”, “95 nahi, 85”, “same for IPD-002”.</p>
        </div>}
      </div>

      <form className={styles.compose} onSubmit={event => { event.preventDefault(); void ask(text); }}>
        <label htmlFor="assistant-text" className="visually-hidden">Your request</label>
        <textarea id="assistant-text" ref={input} rows={2} maxLength={500} value={text} placeholder="Say or type a request…" onChange={event => setText(event.target.value)}
          onKeyDown={event => { if (event.key === 'Enter' && !event.shiftKey) { event.preventDefault(); void ask(text); } }} />
        <div className={styles.composeButtons}>
          {info && <MicButton language={info} disabled={busy || actionBusy} listenToken={listenToken}
            labels={{ speak: 'Speak', stop: 'Stop', listening: 'Listening…', preparing: 'Preparing microphone…', micUnavailable: 'Microphone not available: type instead.', notHeard: 'Not heard. Try again.' }}
            onListening={() => { bargeIn.current?.stop(); }}
            onInterim={words => { if (words) setText(words); }}
            onTranscript={words => void heard(words)} onUnavailable={message => setError(message)} onNotice={message => setError(message)} />}
          <button type="submit" className="secondary-button" disabled={busy || actionBusy || !text.trim()}>Ask</button>
          {speaking && <button type="button" className="secondary-button" onClick={() => { stopSpeaking(); bargeIn.current?.stop(); setSpeaking(false); }}>Stop talking</button>}
          <div className={styles.langs} role="group" aria-label="Language you speak">
            {['en', 'hi', 'ta'].filter(code => languages.some(language => language.code === code)).map(code =>
              <button key={code} type="button" aria-pressed={info?.code === code} onClick={() => chooseVoice(code as LanguageCode)}>{LANG_LABEL[code]}</button>)}
          </div>
        </div>
      </form>
    </section>}
  </>;
}
