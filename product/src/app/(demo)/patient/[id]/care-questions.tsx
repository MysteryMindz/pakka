'use client';

import { useCallback, useEffect, useState } from 'react';
import type { CareQuestion } from '@/server/store';
import type { CareQuestionResult } from '@/server/visit-service';
import type { VisitSnapshot } from '@/server/store';
import { currentFact } from '@/domain/commands';

type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
};
type VoiceWindow = Window & typeof globalThis & { SpeechRecognition?: new () => Recognition; webkitSpeechRecognition?: new () => Recognition };

export default function PatientCareQuestions({ encounterId }: { encounterId: string }) {
  const [words, setWords] = useState('');
  const [result, setResult] = useState<CareQuestionResult | null>(null);
  const [questions, setQuestions] = useState<CareQuestion[]>([]);
  const [micAvailable, setMicAvailable] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const url = `/api/visits/${encodeURIComponent(encounterId)}/care-questions`;

  const refresh = useCallback(async () => {
    const [questionsResponse, visitResponse] = await Promise.all([
      fetch(url, { cache: 'no-store' }), fetch(`/api/visits/${encodeURIComponent(encounterId)}`, { cache: 'no-store' })
    ]);
    if (!questionsResponse.ok || !visitResponse.ok) throw new Error('Care questions could not load');
    const nextQuestions = await questionsResponse.json() as CareQuestion[];
    const snapshot = await visitResponse.json() as VisitSnapshot;
    setQuestions(nextQuestions);
    const current = currentFact(snapshot.encounter, 'care-instruction');
    setResult(previous => previous?.kind === 'answered' &&
      (snapshot.outputs.patient_playback.status !== 'current' || current?.revision !== previous.sourceRevision)
      ? null : previous);
  }, [encounterId, url]);

  useEffect(() => {
    const voiceWindow = window as VoiceWindow;
    setMicAvailable(Boolean(voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition));
    setSpeechAvailable('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window);
    refresh().catch(() => setMessage('Care questions could not load. Refresh the page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 4000);
    return () => { window.clearInterval(timer); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); };
  }, [refresh]);

  function listen() {
    const voiceWindow = window as VoiceWindow;
    const Constructor = voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition;
    if (!Constructor) { setMessage('Microphone recognition is unavailable. Type your question.'); return; }
    const recognition = new Constructor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = event => { setWords(event.results[0]?.[0]?.transcript ?? ''); setResult(null);
      setMessage('Review the recognized question, then ask Pakka.'); };
    recognition.onerror = () => setMessage('Could not hear clearly. Try again or type your question.');
    try { setMessage('Listening for your question.'); recognition.start(); }
    catch { setMessage('Microphone could not start. Type your question.'); }
  }

  async function ask() {
    if (words.trim().length < 3) { setMessage('Enter a question of at least three characters.'); return; }
    setBusy(true); setResult(null); setMessage('');
    try {
      const response = await fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ exactText: words.trim(), actionId: crypto.randomUUID(), syntheticAcknowledged: true }) });
      const data = await response.json() as CareQuestionResult & { error?: string };
      if (!response.ok) throw new Error(data.error || 'Could not check the question');
      setResult(data);
      if (data.kind === 'deferred') await refresh();
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not check the question.'); }
    finally { setBusy(false); }
  }

  function speak() {
    if (!result || !speechAvailable) { setMessage('Speech playback is unavailable. Read the answer below.'); return; }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(result.answer);
    utterance.lang = 'en-IN'; utterance.rate = 0.85;
    utterance.onerror = () => setMessage('Speech playback failed. The text remains visible.');
    window.speechSynthesis.speak(utterance);
  }

  return <section className="panel" aria-label="My care plan questions">
    <h2>Ask about my care plan</h2>
    <p className="hint">English demo. Pakka can repeat only facts in the current doctor-confirmed instruction. It saves other questions for the doctor; it gives no new medical advice.</p>
    <button type="button" onClick={listen} disabled={!micAvailable || busy}>Speak a care question</button>
    {!micAvailable && <p className="hint">Browser microphone recognition is unavailable. You can type instead.</p>}
    <label htmlFor="care-question"><strong>Your exact question</strong></label>
    <textarea id="care-question" rows={2} maxLength={280} value={words} onChange={event => { setWords(event.target.value); setResult(null); }} placeholder="How many days?" />
    <button type="button" onClick={() => void ask()} disabled={busy || words.trim().length < 3}>Check confirmed plan</button>
    {message && <p role="status">{message}</p>}
    {result && <div className="fact-box" aria-live="polite">
      <h3>{result.kind === 'answered' ? 'From the doctor-confirmed instruction' : 'Question saved for the doctor'}</h3>
      <p className="care-text">{result.answer}</p>
      {result.kind === 'answered' && <p className="hint">Exact doctor words: “{result.sourceText}” · instruction revision {result.sourceRevision}</p>}
      <button type="button" onClick={speak} disabled={!speechAvailable}>Hear this response</button>
    </div>}
    <h3>Questions for the doctor</h3>
    {questions.length ? <ul>{questions.map(question => <li key={question.id}>“{question.exactText}”</li>)}</ul>
      : <p className="hint">No unanswered questions have been saved.</p>}
  </section>;
}
