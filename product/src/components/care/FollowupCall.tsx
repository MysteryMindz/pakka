'use client';

// Follow-up call simulator (demo): a staff member plays the patient on this device. Pakka speaks the questions in the
// patient's language and listens to each answer; danger words alert the nurse at once, and the end of the call sends
// a summary task. No phone line is used. This is how a real outbound call would run on the same rules.
import { useEffect, useRef, useState } from 'react';
import MicButton from '@/components/MicButton';
import type { LanguageCode } from '@/domain/languages';
import { speak, stopSpeaking, unlockAudio, waitUntilSilent } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';

type Say = { text: string; language: LanguageCode; draft: boolean };
interface Script { language: LanguageCode; intro: Say; questions: { id: 'medicines' | 'symptoms' | 'other'; say: Say }[]; closing: Say; closingUrgent: Say }
type Answer = { question: Script['questions'][number]['id']; exactText: string; flag: string; note: string };
type Phase = 'idle' | 'calling' | 'done';

const FLAG_LABEL: Record<string, string> = { urgent: '⚠ urgent', attention: 'needs a call back', ok: 'fine', unclear: 'unclear' };
const newId = () => (typeof crypto !== 'undefined' && 'randomUUID' in crypto ? crypto.randomUUID() : `${Date.now()}-${Math.random()}`);

export default function FollowupCall({ visitId }: { visitId: string }) {
  const { infoFor } = useLanguage();
  const [script, setScript] = useState<Script | null>(null);
  const [phase, setPhase] = useState<Phase>('idle');
  const [step, setStep] = useState(0);
  const [answers, setAnswers] = useState<Answer[]>([]);
  const [listenToken, setListenToken] = useState(0);
  const [result, setResult] = useState<string>('');
  const [error, setError] = useState('');
  const [typed, setTyped] = useState('');
  const live = useRef(false);

  useEffect(() => {
    fetch(`/api/visits/${encodeURIComponent(visitId)}/followup`, { cache: 'no-store' })
      .then(response => response.ok ? response.json() as Promise<Script> : null).then(setScript).catch(() => undefined);
    return () => { live.current = false; stopSpeaking(); };
  }, [visitId]);

  const info = script ? infoFor(script.language) : null;

  async function say(words: string, thenListen: boolean) {
    if (!info) return;
    const spoken = await speak(words, info);
    if (spoken === 'server' || spoken === 'browser') await waitUntilSilent();
    if (thenListen && live.current) setListenToken(value => value + 1);
  }

  function start() {
    if (!script) return;
    unlockAudio();
    live.current = true;
    setPhase('calling'); setStep(0); setAnswers([]); setResult(''); setError('');
    void say(`${script.intro.text} ${script.questions[0].say.text}`, true);
  }

  async function answer(words: string) {
    if (!script || phase !== 'calling' || !words.trim()) return;
    const question = script.questions[step];
    setTyped('');
    const response = await fetch(`/api/visits/${encodeURIComponent(visitId)}/followup`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ question: question.id, exactText: words, actionId: newId() }) }).catch(() => null);
    const read = response?.ok ? await response.json() as { flag: string; note: string } : { flag: 'unclear', note: 'Could not read the answer.' };
    const next = [...answers, { question: question.id, exactText: words.trim(), ...read }];
    setAnswers(next);
    if (step + 1 < script.questions.length) {
      setStep(step + 1);
      void say(script.questions[step + 1].say.text, true);
      return;
    }
    live.current = false;
    setPhase('done');
    const urgent = next.some(item => item.flag === 'urgent');
    void say(urgent ? script.closingUrgent.text : script.closing.text, false);
    const finished = await fetch(`/api/visits/${encodeURIComponent(visitId)}/followup`, { method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ finish: true, answers: next.map(({ question: id, exactText }) => ({ question: id, exactText })), actionId: newId() }) }).catch(() => null);
    if (finished?.ok) {
      const body = await finished.json() as { summary: { title: string }; task: { recipient: string } };
      setResult(`${body.summary.title}. Task sent to ${body.task.recipient}.`);
    } else setError('The summary could not be sent. The answers are shown below.');
  }

  if (!script) return null;
  const question = script.questions[step];

  return <section className="panel followup-call" aria-label="Follow-up call">
    <div className="followup-head">
      <div>
        <h2>📞 Follow-up call</h2>
        <p className="hint">A simulated call a few days after the visit, in the patient’s language ({info?.nativeName ?? script.language}). You play the patient. No phone line is used.</p>
      </div>
      {phase !== 'calling' ? <button type="button" className="accent-button" onClick={start}>{phase === 'done' ? 'Call again' : 'Start the call'}</button>
        : <button type="button" className="secondary-button" onClick={() => { live.current = false; stopSpeaking(); setPhase('idle'); }}>Hang up</button>}
    </div>
    {phase === 'calling' && <div className="followup-live">
      <p className="followup-ring" aria-hidden="true"><span /><span /><span /></p>
      <p lang={info?.bcp47}><strong>Question {step + 1} of {script.questions.length}:</strong> {question.say.text}{question.say.draft && <span className="draft-badge">draft</span>}</p>
      {info && <MicButton language={info} listenToken={listenToken} onListening={() => stopSpeaking()}
        labels={{ speak: 'Answer', stop: 'Stop', listening: 'Listening…', preparing: 'Preparing microphone…', micUnavailable: 'Microphone not available: type the answer.', notHeard: 'Not heard. Try again.' }}
        onTranscript={words => void answer(words)} onUnavailable={message => setError(message)} onNotice={message => setError(message)} />}
      <form className="followup-type" onSubmit={event => { event.preventDefault(); void answer(typed); }}>
        <label className="visually-hidden" htmlFor="followup-typed">Type the patient’s answer</label>
        <input id="followup-typed" value={typed} onChange={event => setTyped(event.target.value)} placeholder="…or type the answer" />
        <button type="submit" className="secondary-button" disabled={!typed.trim()}>Send</button>
      </form>
    </div>}
    {error && <p className="error" role="alert">{error}</p>}
    {result && <p className="followup-result" role="status">{result}</p>}
    {answers.length > 0 && <ol className="followup-answers">{answers.map(item => <li key={item.question} className={`flag-${item.flag}`}>
      <span>“{item.exactText}”</span> <em>{FLAG_LABEL[item.flag] ?? item.flag}</em> <small>{item.note}</small>
    </li>)}</ol>}
  </section>;
}
