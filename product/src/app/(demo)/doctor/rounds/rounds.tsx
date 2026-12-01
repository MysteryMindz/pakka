'use client';

// Voice ward rounds: Pakka reads each of today's patients from the record (the same no-AI summary as the doctor's
// page), then listens. "Next", "repeat", "open" and "stop" (agla, dobara, kholo, band; அடுத்து, மீண்டும், திற, நிறுத்து)
// move through the list hands-free. Opening a patient goes to the doctor's page, where dictation and the care plan are.
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useCallback, useEffect, useRef, useState } from 'react';
import MicButton from '@/components/MicButton';
import type { LanguageCode } from '@/domain/languages';
import { speak, stopSpeaking, unlockAudio, waitUntilSilent } from '@/lib/client/speak';
import { useLanguage } from '@/lib/client/use-language';
import type { WorklistRow } from '@/server/worklist';
import type { VisitSummary } from '@/server/visit-summary';

type Command = 'next' | 'previous' | 'repeat' | 'open' | 'stop' | null;

/** A rounds command in English, Hinglish/Hindi or Tamil. */
export function roundsCommand(words: string): Command {
  const t = words.toLowerCase().normalize('NFC').replace(/[.,!?।]/g, ' ').trim();
  if (/\b(?:stop|end|finish|pause|band karo|bas|ruko|niruthu)\b|बंद|रुको|நிறுத்து/iu.test(t)) return 'stop';
  if (/\b(?:next|skip|agla|agle|aage|adutha|aduthu)\b|अगला|आगे|அடுத்த/iu.test(t)) return 'next';
  if (/\b(?:previous|back|go back|pichla|peeche|munthaya|munnadi)\b|पिछला|முந்தைய/iu.test(t)) return 'previous';
  if (/\b(?:repeat|again|say again|dobara|phir se|thirumba|marupadi)\b|दोबारा|फिर से|மீண்டும்|திரும்ப/iu.test(t)) return 'repeat';
  if (/\b(?:open|kholo|thira|show|details?)\b|खोलो|திற/iu.test(t)) return 'open';
  return null;
}

const STATUS: Record<WorklistRow['status'], string> = { waiting: 'waiting', called: 'called in', seen: 'seen' };
const HELP: Record<string, string> = {
  en: 'Say next, repeat, open, or stop.',
  hi: 'Agla, dobara, kholo, ya band boliye.',
  ta: 'அடுத்து, மீண்டும், திற, அல்லது நிறுத்து என்று சொல்லுங்கள்.',
};

export default function Rounds() {
  const router = useRouter();
  const { languages, info: uiInfo } = useLanguage();
  const [code, setCode] = useState<LanguageCode>('en');
  const info = languages.find(language => language.code === code) ?? uiInfo;
  const [rows, setRows] = useState<WorklistRow[] | null>(null);
  const [index, setIndex] = useState(0);
  const [running, setRunning] = useState(false);
  const [summary, setSummary] = useState<VisitSummary | null>(null);
  const [heard, setHeard] = useState('');
  const [listenToken, setListenToken] = useState(0);
  const [error, setError] = useState('');
  const live = useRef(false);

  useEffect(() => {
    fetch('/api/doctor/visits', { cache: 'no-store' })
      .then(response => response.ok ? response.json() as Promise<{ visits: WorklistRow[] }> : Promise.reject(new Error('Could not load today’s patients.')))
      .then(body => setRows(body.visits))
      .catch((problem: Error) => setError(problem.message));
  }, []);

  const readOut = useCallback(async (at: number) => {
    if (!rows?.length || !info) return;
    const row = rows[at];
    setSummary(null);
    const response = await fetch(`/api/visits/${encodeURIComponent(row.encounterId)}/summary`, { cache: 'no-store' }).catch(() => null);
    const body = response?.ok ? await response.json() as VisitSummary : null;
    if (!live.current) return;
    setSummary(body);
    const who = [row.english?.name ?? row.name, row.age ? `${row.age} years` : null, row.sex].filter(Boolean).join(', ');
    const lines = body?.lines.slice(0, 5).map(line => `${line.flag === 'urgent' ? 'Urgent: ' : ''}${line.text}`) ?? [];
    const words = [`Patient ${at + 1} of ${rows.length}. Token ${row.token}${who ? `, ${who}` : ''}. ${STATUS[row.status]}.`,
      row.english?.problem ?? row.problem ? `Problem: ${row.english?.problem ?? row.problem}.` : '', ...lines, HELP[code] ?? HELP.en].filter(Boolean).join(' ');
    const result = await speak(words, info);
    if (result === 'server' || result === 'browser') await waitUntilSilent();
    if (live.current) setListenToken(value => value + 1);
  }, [rows, info, code]);

  function start() {
    unlockAudio();
    live.current = true;
    setRunning(true);
    void readOut(index);
  }
  function stop() {
    live.current = false;
    setRunning(false);
    stopSpeaking();
  }
  function go(to: number) {
    if (!rows?.length) return;
    const next = Math.max(0, Math.min(rows.length - 1, to));
    setIndex(next);
    if (live.current) void readOut(next);
  }

  function onHeard(words: string) {
    setHeard(words);
    const command = roundsCommand(words);
    if (!rows?.length) return;
    if (command === 'stop') { stop(); void speak(code === 'hi' ? 'Rounds band.' : code === 'ta' ? 'சுற்று நிறுத்தப்பட்டது.' : 'Rounds stopped.', info!); return; }
    if (command === 'next') {
      if (index >= rows.length - 1) { stop(); void speak('That was the last patient. Rounds done.', info!); return; }
      go(index + 1); return;
    }
    if (command === 'previous') { go(index - 1); return; }
    if (command === 'repeat') { void readOut(index); return; }
    if (command === 'open') { stop(); router.push(`/doctor/${encodeURIComponent(rows[index].encounterId)}`); return; }
    void (async () => {
      const result = await speak(`I didn’t catch that. ${HELP[code] ?? HELP.en}`, info!);
      if (result === 'server' || result === 'browser') await waitUntilSilent();
      if (live.current) setListenToken(value => value + 1);
    })();
  }

  if (error) return <p className="error" role="alert">{error}</p>;
  if (!rows) return <p role="status">Loading today’s patients…</p>;
  if (!rows.length) return <p>No patients are registered today. Rounds start when patients register.</p>;
  const row = rows[index];

  return <section className="rounds" aria-label="Voice rounds">
    <div className="rounds-bar">
      {!running ? <button type="button" className="accent-button" onClick={start}>▶ Start rounds</button>
        : <button type="button" className="secondary-button" onClick={stop}>■ Stop rounds</button>}
      <div className="rounds-langs" role="group" aria-label="Language for rounds">
        {(['en', 'hi', 'ta'] as LanguageCode[]).filter(value => languages.some(language => language.code === value)).map(value =>
          <button key={value} type="button" aria-pressed={code === value} onClick={() => setCode(value)}>{value === 'en' ? 'English' : value === 'hi' ? 'हिन्दी' : 'தமிழ்'}</button>)}
      </div>
      <span className="hint">Patient {index + 1} of {rows.length}</span>
    </div>

    <ol className="rounds-track" aria-label="Today’s patients">
      {rows.map((item, at) => <li key={item.encounterId} className={at === index ? 'is-current' : at < index ? 'is-done' : ''}>
        <button type="button" onClick={() => go(at)} aria-current={at === index ? 'step' : undefined}>{item.token}</button>
      </li>)}
    </ol>

    <article className={`rounds-card${running ? ' is-live' : ''}`} key={row.encounterId}>
      <header>
        <p className="eyebrow">Token {row.token} · {row.department} · {STATUS[row.status]}</p>
        <h2>{row.english?.name ?? row.name ?? 'Patient'}{row.english?.name && row.english.name !== row.name ? <small> ({row.name})</small> : null}</h2>
        <p>{[row.age && `${row.age} years`, row.sex].filter(Boolean).join(' · ')}{row.english?.problem ?? row.problem ? ` — ${row.english?.problem ?? row.problem}` : ''}
          {row.english?.problem && row.problem !== row.english.problem ? <small className="said-original"> (said: {row.problem})</small> : null}</p>
      </header>
      {summary ? <ul className="rounds-lines">{summary.lines.slice(0, 6).map((line, at) => <li key={at} className={line.flag ? `flag-${line.flag}` : ''}>{line.text}</li>)}</ul>
        : <p className="hint">{running ? 'Reading the record…' : 'Start rounds to hear this patient’s summary.'}</p>}
      {summary && <p className="hint">{summary.notice}</p>}
      <div className="rounds-actions">
        <button type="button" className="secondary-button" onClick={() => go(index - 1)} disabled={index === 0}>← Previous</button>
        <Link className="secondary-button" href={`/doctor/${encodeURIComponent(row.encounterId)}`}>Open patient</Link>
        <button type="button" className="secondary-button" onClick={() => go(index + 1)} disabled={index === rows.length - 1}>Next →</button>
      </div>
    </article>

    <div className="rounds-mic">
      {info && <MicButton language={info} disabled={!running} listenToken={listenToken} onListening={() => stopSpeaking()}
        labels={{ speak: 'Speak a command', stop: 'Stop', listening: 'Listening…', preparing: 'Preparing microphone…', micUnavailable: 'Microphone not available: use the buttons.', notHeard: 'Not heard. Say next, repeat, open or stop.' }}
        onTranscript={words => onHeard(words)} onUnavailable={message => setHeard(message)} onNotice={message => setHeard(message)} />}
      {heard && <p className="hint" role="status">Heard: “{heard}”</p>}
    </div>
  </section>;
}
