'use client';

import { useEffect, useRef, useState } from 'react';
import { answerRegistration, emptyRegistration, nextQuestion, questions, registrationFields, registrationReadback, registrationSpokenReadback, type RegistrationDraft, type RegistrationField } from '@/domain/registration';
import type { RegistrationReceipt } from '@/server/registration-service';

type Recognition = {
  lang: string;
  interimResults: boolean;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  onerror: (() => void) | null;
  start: () => void;
};
type VoiceWindow = Window & typeof globalThis & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export default function RegistrationWorkbench() {
  const [draft, setDraft] = useState<RegistrationDraft>(emptyRegistration);
  const [active, setActive] = useState<RegistrationField>('name');
  const [editing, setEditing] = useState(true);
  const [words, setWords] = useState('');
  const [micAvailable, setMicAvailable] = useState(false);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [actionId] = useState(() => crypto.randomUUID());
  const alertAction = useRef<{ words: string; id: string } | null>(null);
  const readback = registrationReadback(draft);
  const showingReadback = Boolean(readback && !editing);

  useEffect(() => {
    const voiceWindow = window as VoiceWindow;
    setMicAvailable(Boolean(voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition));
    setSpeechAvailable('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window);
    return () => { if ('speechSynthesis' in window) window.speechSynthesis.cancel(); };
  }, []);

  function speak(text: string) {
    if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) {
      setMessage('Spoken playback is unavailable. Read the large text on screen.'); return;
    }
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'en-IN';
    utterance.rate = 0.85;
    utterance.onerror = () => setMessage('Spoken playback failed. The words remain visible.');
    window.speechSynthesis.speak(utterance);
  }

  function listen() {
    const voiceWindow = window as VoiceWindow;
    const Constructor = voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition;
    if (!Constructor) { setMessage('Microphone recognition is unavailable. Type your answer.'); return; }
    const recognition = new Constructor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = event => {
      const heard = event.results[0]?.[0]?.transcript ?? '';
      if (showingReadback && /^(yes|yes correct)$/i.test(heard.trim())) { void confirm(); return; }
      if (showingReadback && /^no\b/i.test(heard.trim())) { setActive('name'); setEditing(true); setWords(''); setMessage('Choose the field to correct, then speak its replacement.'); return; }
      setWords(heard);
      setMessage('Review the recognized words before saving.');
    };
    recognition.onerror = () => setMessage('Could not hear clearly. Try again or type the answer.');
    try { recognition.start(); setMessage('Listening for one answer…'); }
    catch { setMessage('Microphone could not start. Type your answer.'); }
  }

  function saveAnswer() {
    const updated = answerRegistration(draft, active, words);
    setDraft(updated);
    if (updated.warning) {
      speak(updated.warning);
      void sendSafetyAlert(words);
      return;
    }
    if (updated.error) { setMessage(updated.error); speak(updated.error); return; }
    setWords('');
    const next = nextQuestion(updated);
    if (next) { setActive(next); setEditing(true); setMessage(`Saved from your words. Next: ${questions[next]}`); speak(questions[next]); }
    else { setEditing(false); setMessage('All fields are filled. Review the full read-back before confirming.'); }
  }

  async function sendSafetyAlert(exactText: string) {
    setMessage('Sending a synthetic nurse alert. Seek emergency staff directly now.');
    if (alertAction.current?.words !== exactText) alertAction.current = { words: exactText, id: crypto.randomUUID() };
    try {
      const response = await fetch('/api/safety-alerts', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ exactText, actionId: alertAction.current.id, syntheticAcknowledged: true }) });
      if (!response.ok) throw new Error('Alert delivery failed');
      setMessage('Demo nurse alert sent. Seek emergency staff directly; this is not an emergency dispatch.');
    } catch {
      setMessage('Demo nurse alert not delivered. Seek emergency staff directly; do not wait for the app.');
    }
  }

  async function confirm() {
    if (!readback || busy) return;
    setBusy(true); setMessage('Issuing a synthetic token…');
    try {
      const answers = Object.fromEntries(registrationFields.map(field => [field, draft.fields[field]!.exactText]));
      const response = await fetch('/api/registration', { method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ answers, actionId, syntheticAcknowledged: true }) });
      const result = await response.json() as RegistrationReceipt & { error?: string };
      if (!response.ok) throw new Error(result.error ?? 'Registration failed');
      window.location.assign(`/token/${encodeURIComponent(result.encounterId)}`);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Registration failed'); setBusy(false); }
  }

  return <section className="panel" aria-labelledby="register-question">
    <div className="eyebrow">Question {registrationFields.indexOf(active) + 1} of {registrationFields.length} · English voice sample</div>
    <h2 id="register-question">{showingReadback ? 'Review every answer' : questions[active]}</h2>
    {!showingReadback && <>
      <button type="button" onClick={() => speak(questions[active])} disabled={!speechAvailable}>Hear question aloud</button>{' '}
      <button type="button" onClick={listen} disabled={!micAvailable}>Speak my answer</button>
      <label htmlFor="registration-words" className="field-label">Your exact words</label>
      <textarea id="registration-words" value={words} onChange={event => setWords(event.target.value)} rows={3} placeholder="Speak with the microphone or type here" />
      <button type="button" onClick={saveAnswer} disabled={!words.trim()}>Save this answer</button>
    </>}
    {draft.warning && <div className="danger-warning" role="alert">{draft.warning}<p>To correct a recognition mistake, choose the problem field and enter the correct words.</p></div>}
    <p role="status">{message}</p>
    <div className="fact-box">
      <h2>Answers from your words</h2>
      <ul className="registration-list">{registrationFields.map(field => <li key={field}>
        <strong>{field}</strong>: {draft.fields[field]?.value ?? 'Still needed'}
        {draft.fields[field] && <small>From: “{draft.fields[field]!.exactText}”</small>}
        <button type="button" className="secondary-button" onClick={() => { setActive(field); setEditing(true); setWords(''); setMessage(`Correct ${field}, then save.`); }}>Change {field}</button>
      </li>)}</ul>
    </div>
    {showingReadback && <div className="fact-box">
      <h2>Read-back</h2>
      <p className="care-text">{readback}</p>
      <button type="button" onClick={() => { const spoken = registrationSpokenReadback(draft); if (spoken) speak(spoken); }} disabled={!speechAvailable}>Hear full read-back</button>{' '}
      <button type="button" onClick={listen} disabled={!micAvailable}>Speak yes or no</button>{' '}
      <button type="button" onClick={confirm} disabled={busy}>Yes, correct — get demo token</button>
      <p className="hint">If anything is wrong, use a Change button above. Confirmation creates a fictional OPD visit only.</p>
    </div>}
  </section>;
}
