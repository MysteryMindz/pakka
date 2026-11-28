'use client';

import { useCallback, useEffect, useState } from 'react';
import { currentFact } from '@/domain/commands';
import { formatInstruction, readInstruction } from '@/domain/instructions';
import { compareTeachBack, readTeachBackAttempt } from '@/domain/teachback';
import type { VisitSnapshot } from '@/server/store';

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

function currentPlayback(snapshot: VisitSnapshot | null): string | null {
  if (!snapshot || snapshot.outputs.patient_playback.status !== 'current') return null;
  const fact = currentFact(snapshot.encounter, 'care-instruction');
  if (!fact || fact.status !== 'confirmed' || fact.source.exactText === undefined) return null;
  const instruction = readInstruction(fact.value);
  if (!instruction || instruction.exactText !== fact.source.exactText) return null;
  return formatInstruction(instruction);
}

export default function PatientPlayback({ encounterId }: { encounterId: string }) {
  const [snapshot, setSnapshot] = useState<VisitSnapshot | null>(null);
  const [speechAvailable, setSpeechAvailable] = useState(false);
  const [micAvailable, setMicAvailable] = useState(false);
  const [repeatWords, setRepeatWords] = useState('');
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState('');
  const text = currentPlayback(snapshot);
  const planFact = snapshot ? currentFact(snapshot.encounter, 'care-instruction') : undefined;
  const plan = planFact && text ? readInstruction(planFact.value) : null;
  const attemptFact = snapshot ? currentFact(snapshot.encounter, 'teachback-attempt') : undefined;
  const attempt = attemptFact && planFact ? readTeachBackAttempt(attemptFact.value, attemptFact.source.exactText, planFact.revision) : null;
  const comparison = plan && attempt ? compareTeachBack(plan, attempt.text) : null;

  const refresh = useCallback(async (): Promise<VisitSnapshot> => {
    const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}`, { cache: 'no-store' });
    if (!response.ok) throw new Error('Could not load the shared record');
    const next = await response.json() as VisitSnapshot;
    setSnapshot(next);
    if (!currentPlayback(next) && typeof window !== 'undefined' && 'speechSynthesis' in window) window.speechSynthesis.cancel();
    return next;
  }, [encounterId]);

  useEffect(() => {
    setSpeechAvailable('speechSynthesis' in window && 'SpeechSynthesisUtterance' in window);
    const voiceWindow = window as VoiceWindow;
    setMicAvailable(Boolean(voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition));
    refresh().catch(() => setMessage('Could not load the shared record. Refresh the page.'));
    const timer = window.setInterval(() => refresh().catch(() => {}), 4000);
    return () => { window.clearInterval(timer); if ('speechSynthesis' in window) window.speechSynthesis.cancel(); };
  }, [refresh]);

  async function play() {
    setMessage('');
    try {
      const latest = await refresh();
      const reviewedText = currentPlayback(latest);
      if (!reviewedText) throw new Error('The doctor has not published a current instruction.');
      if (!('speechSynthesis' in window) || !('SpeechSynthesisUtterance' in window)) throw new Error('Speech playback is unavailable in this browser. Read the confirmed text below.');
      window.speechSynthesis.cancel();
      const utterance = new SpeechSynthesisUtterance(reviewedText);
      utterance.lang = 'en-IN';
      utterance.rate = 0.85;
      utterance.onerror = () => setMessage('Speech playback failed. The confirmed text remains visible below.');
      window.speechSynthesis.speak(utterance);
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Playback unavailable.'); }
  }

  function listen() {
    const voiceWindow = window as VoiceWindow;
    const Constructor = voiceWindow.SpeechRecognition || voiceWindow.webkitSpeechRecognition;
    if (!Constructor) { setMessage('Microphone recognition is unavailable. Type your repeat-back instead.'); return; }
    const recognition = new Constructor();
    recognition.lang = 'en-IN';
    recognition.interimResults = false;
    recognition.onresult = event => {
      setRepeatWords(event.results[0]?.[0]?.transcript ?? '');
      setMessage('Review the recognized words, then save your repeat-back.');
    };
    recognition.onerror = () => setMessage('Microphone recognition failed. Type your repeat-back instead.');
    try { recognition.start(); setMessage('Listening. Speak your instruction in your own words.'); }
    catch { setMessage('Microphone could not start. Type your repeat-back instead.'); }
  }

  async function saveRepeatBack() {
    if (!snapshot || !planFact || !text || !repeatWords.trim()) return;
    setSaving(true);
    setMessage('');
    try {
      const response = await fetch(`/api/visits/${encodeURIComponent(encounterId)}/commands`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          encounterId, expectedRevision: snapshot.encounter.revision, actionId: crypto.randomUUID(), actorRole: 'patient',
          command: {
            type: attemptFact ? 'correct' : 'propose', factId: 'teachback-attempt',
            ...(attemptFact ? {} : { kind: 'teachback_attempt' }),
            value: JSON.stringify({ text: repeatWords, planFactRevision: planFact.revision }),
            source: { kind: 'patient_turn', id: crypto.randomUUID(), exactText: repeatWords }, actorRole: 'patient'
          }
        })
      });
      if (!response.ok) {
        const detail = await response.json() as { error?: string };
        if (response.status === 409) await refresh();
        throw new Error(detail.error || 'Could not save repeat-back');
      }
      await refresh();
      setMessage('Repeat-back saved for clinician review.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'Could not save repeat-back.'); }
    finally { setSaving(false); }
  }

  return <section className="panel" aria-label="Patient playback">
    {text ? <>
      <p className="hint">Doctor-confirmed · revision {snapshot?.outputs.patient_playback.sourceRevision} · English demo voice</p>
      <p className="care-text">{text}</p>
      <button type="button" disabled={!speechAvailable} onClick={() => void play()}>Hear the instruction</button>
      {!speechAvailable && <p className="hint">Browser speech is unavailable. The confirmed text is shown above.</p>}
      <div className="fact-box">
        <h2>Repeat it in your own words</h2>
        <p className="hint">Speak if your browser supports recognition, or type. Check the recognized words before saving. Pakka flags differences for the doctor; it cannot decide whether you understood.</p>
        <button type="button" disabled={!micAvailable || saving} onClick={listen}>Speak my repeat-back</button>
        {!micAvailable && <p className="hint">Microphone recognition is unavailable here. The text path remains usable.</p>}
        <label htmlFor="repeatWords"><strong>Your exact words</strong></label>
        <textarea id="repeatWords" value={repeatWords} onChange={event => setRepeatWords(event.target.value)} rows={3} placeholder="DemoMed 10 mg, one tablet three times a day for two days" />
        <button type="button" disabled={saving || !repeatWords.trim()} onClick={() => void saveRepeatBack()}>Save repeat-back for doctor</button>
        {comparison && <p role="status"><strong>{comparison.status === 'discrepancy' ? 'Difference for doctor review' : comparison.status === 'review_required' ? 'Details missing; doctor review needed' : 'Key details repeated in this attempt'}</strong>{comparison.mismatches.length ? ` · Different: ${comparison.mismatches.join(', ')}` : ''}{comparison.missing.length ? ` · Missing: ${comparison.missing.join(', ')}` : ''}</p>}
        {attemptFact && !comparison && <p className="hint">An earlier repeat-back belongs to a different instruction version. Please repeat the current one.</p>}
      </div>
    </> : <p>No current doctor-confirmed instruction is ready. A proposed or corrected instruction stays silent until the doctor reviews and publishes it.</p>}
    {message && <p role="status">{message}</p>}
  </section>;
}
