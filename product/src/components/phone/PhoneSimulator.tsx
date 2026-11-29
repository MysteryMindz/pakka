'use client';

import Link from 'next/link';
import { useEffect, useRef, useState } from 'react';
import MicButton from '@/components/MicButton';
import { type LanguageInfo } from '@/lib/client/api';
import { useLanguage } from '@/lib/client/use-language';
import { speak, stopSpeaking, unlockAudio } from '@/lib/client/speak';
import { answerPhoneCall, hangUpPhoneCall, PhoneApiError, startPhoneCall, type PhoneCallView } from '@/lib/client/phone-api';
import styles from './PhoneSimulator.module.css';

const keys = ['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'];
const names: Record<string, string> = { en: 'English', hi: 'हिन्दी · Hindi', ta: 'தமிழ் · Tamil' };
const fallbackInfo = (code: string): LanguageInfo => ({
  code, bcp47: ({ en: 'en-IN', hi: 'hi-IN', ta: 'ta-IN' } as Record<string, string>)[code] ?? 'en-IN',
  name: names[code] ?? code, nativeName: names[code] ?? code,
  script: '', status: code === 'en' ? 'reviewed' : 'draft', reviewedBy: null,
  speech: { serverStt: false, serverTts: false },
});

function errorMessage(error: unknown): string {
  if (error instanceof PhoneApiError && error.status === 429) {
    const minutes = Math.max(1, Math.ceil((error.retryAfterSeconds ?? 60) / 60));
    return `Too many registration attempts. Try again in about ${minutes} minute${minutes === 1 ? '' : 's'}.`;
  }
  return error instanceof Error ? error.message : 'The call could not continue. Please try again.';
}

export default function PhoneSimulator() {
  const { infoFor } = useLanguage();
  const [caller, setCaller] = useState('');
  const [acknowledged, setAcknowledged] = useState(false);
  const [call, setCall] = useState<PhoneCallView | null>(null);
  const [digits, setDigits] = useState('');
  const [words, setWords] = useState('');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [audioNotice, setAudioNotice] = useState('');
  const inflight = useRef(false);
  const pending = useRef<{ callId: string; value: string; actionId: string } | null>(null);

  useEffect(() => () => stopSpeaking(), []);

  async function readAloud(next: PhoneCallView) {
    const language = infoFor(next.say.language) ?? fallbackInfo(next.say.language);
    const result = await speak(next.say.text, language);
    setAudioNotice(result === 'text-only' || result === 'blocked'
      ? 'Audio is unavailable here. Read the prompt on screen or try a device with speech support.' : '');
  }

  function show(next: PhoneCallView) {
    setCall(next);
    setDigits('');
    setWords('');
    setMessage('');
    pending.current = null;
    void readAloud(next);
  }

  async function begin() {
    if (inflight.current || !caller.trim() || !acknowledged) return;
    unlockAudio();
    inflight.current = true; setBusy(true); setMessage('');
    try { show(await startPhoneCall(caller.trim(), true)); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { inflight.current = false; setBusy(false); }
  }

  async function answer(answerValue: { digits: string } | { speech: string }) {
    if (!call || call.status !== 'active' || inflight.current) return;
    const value = JSON.stringify(answerValue);
    if (pending.current?.callId !== call.callId || pending.current.value !== value) {
      pending.current = { callId: call.callId, value, actionId: crypto.randomUUID() };
    }
    unlockAudio();
    inflight.current = true; setBusy(true); setMessage('');
    try { show(await answerPhoneCall(call.callId, answerValue, pending.current.actionId)); }
    catch (error) { setMessage(errorMessage(error)); }
    finally { inflight.current = false; setBusy(false); }
  }

  function pressKey(key: string) {
    if (!call?.gather || call.gather.input !== 'digits' || busy) return;
    const gather = call.gather;
    if (key === '#') {
      if (gather.finishOnKey === '#' && digits) void answer({ digits: `${digits}#` });
      return;
    }
    if (key === '*') {
      if (call.step === 'question' && gather.maxDigits === 10 && !digits) void answer({ digits: '*' });
      return;
    }
    if (digits.length >= gather.maxDigits) return;
    const next = digits + key;
    setDigits(next);
    if (gather.maxDigits === 1 || (gather.finishOnKey === null && next.length === gather.maxDigits)) {
      void answer({ digits: next });
    }
  }

  async function endCall() {
    if (!call || inflight.current) return;
    inflight.current = true; setBusy(true); setMessage('');
    try {
      await hangUpPhoneCall(call.callId);
      stopSpeaking();
      setCall(null); setDigits(''); setWords(''); setAudioNotice('');
      setMessage('Call ended. Unfinished call data is removed after 30 minutes.');
    } catch (error) { setMessage(errorMessage(error)); }
    finally { inflight.current = false; setBusy(false); }
  }

  const keypadGather = call?.status === 'active' && call.gather?.input === 'digits' ? call.gather : null;
  const askingForWords = call?.status === 'active' && call.gather?.input === 'speech';
  const speechLanguage = call ? infoFor(call.language) ?? fallbackInfo(call.language) : fallbackInfo('en');

  return <section className={styles.layout} aria-label="Simulated phone call">
    <div className={styles.phone}>
      <div className={styles.display}>
        <div className={styles.phoneTop}><span>● Pakka</span><span>{call ? 'Call connected' : 'Ready to call'}</span></div>
        <div className={styles.callTitle}>{call ? (names[call.language] ?? 'Registration') : 'Outpatient registration'}</div>
        {call ? <>
          <p className={styles.step}>Step: {call.step === 'language' ? 'Choose language' : call.step === 'consent' ? 'Consent' : call.step === 'question' ? 'Answer one question' : call.step === 'confirm' ? 'Read back' : call.step === 'done' ? 'Complete' : 'Call ended'}</p>
          {call.say.draft && <span className={styles.draft}>Draft translation · needs local review</span>}
          <p className={styles.prompt} lang={speechLanguage.bcp47} aria-live="polite">{call.say.text}</p>
          {audioNotice && <p className={styles.audioNotice} role="status">{audioNotice}</p>}
          <button className={styles.listen} type="button" onClick={() => { unlockAudio(); void readAloud(call); }}>▶ Listen again</button>
        </> : <p className={styles.startText}>A simulated call with voice prompts and keypad answers. No telephone line is connected.</p>}
      </div>

      {!call && <form className={styles.startForm} onSubmit={event => { event.preventDefault(); void begin(); }}>
        <label htmlFor="caller-number">Fictional caller number</label>
        <input id="caller-number" type="tel" autoComplete="off" inputMode="tel" maxLength={20} value={caller}
          onChange={event => setCaller(event.target.value)} placeholder="Use a made-up number" required />
        <label className={styles.agree} htmlFor="synthetic-agree"><input id="synthetic-agree" type="checkbox" checked={acknowledged}
          onChange={event => setAcknowledged(event.target.checked)} /> I will use fictional details only. This is a browser simulation.</label>
        <button type="submit" disabled={busy || !caller.trim() || !acknowledged}>Start simulated call</button>
      </form>}

      {call && keypadGather && <div className={styles.keypadWrap}>
        <p className={styles.inputLabel}>{call.step === 'language' ? 'Press 1 English · 2 Hindi · 3 Tamil' : call.step === 'consent' ? 'Press 1 to agree · 2 to end' : call.step === 'confirm' ? 'Press 1 if correct · 2 to restart' : keypadGather.maxDigits === 3 ? 'Enter age, then press #' : 'Enter a 10-digit mobile number, or * for caller number'}</p>
        <output className={styles.digits} aria-live="polite" aria-label="Keys entered">{digits || '—'}</output>
        <div className={styles.keypad}>{keys.map(key => <button key={key} type="button" disabled={busy || (key === '#' && keypadGather.finishOnKey !== '#') || (key === '*' && !(call.step === 'question' && keypadGather.maxDigits === 10))}
          onClick={() => pressKey(key)} aria-label={key === '*' ? 'Star, use caller number' : key === '#' ? 'Hash, finish entry' : `Key ${key}`}>{key}</button>)}</div>
        {keypadGather.maxDigits > 1 && <button type="button" className={styles.clear} disabled={busy || !digits} onClick={() => setDigits('')}>Clear keys</button>}
      </div>}

      {askingForWords && <div className={styles.wordsWrap}>
        <MicButton language={speechLanguage} disabled={busy} labels={{ speak: 'Speak answer', stop: 'Stop recording', listening: 'Listening', micUnavailable: 'Microphone unavailable. Type your answer below.', notHeard: 'Could not hear that. Try again or type.' }}
          onTranscript={text => { setWords(text); setMessage('Check the recognised words, then send.'); }} onUnavailable={setMessage} onNotice={setMessage} />
        <label htmlFor="phone-answer">Your exact words</label>
        <textarea id="phone-answer" rows={3} maxLength={300} value={words} onChange={event => setWords(event.target.value)} placeholder="Speak or type; review before sending" />
        <button type="button" disabled={busy || !words.trim()} onClick={() => void answer({ speech: words.trim() })}>Send reviewed words</button>
      </div>}

      {call?.status === 'active' && <button className={styles.hangup} type="button" disabled={busy} onClick={() => void endCall()}>End call</button>}
      {call && call.status !== 'active' && <button className={styles.restart} type="button" onClick={() => { stopSpeaking(); setCall(null); setCaller(''); setAcknowledged(false); setAudioNotice(''); setMessage(''); }}>Try another call</button>}
    </div>

    <aside className={styles.details}>
      <h2>What this shows</h2>
      <ol><li>Choose English, Hindi or Tamil with the keypad.</li><li>Hear the consent and press 1 to agree.</li><li>Speak each answer; enter age and mobile by keypad.</li><li>Hear the read-back and press 1 to confirm.</li></ol>
      {call?.status === 'completed' && call.receipt && <div className={styles.receipt} role="status">
        <h3>Registration complete</h3>
        <p>Token <strong>{call.receipt.token}</strong> · {call.receipt.department}, {call.receipt.room}</p>
        <p>Visit <strong>{call.receipt.encounterId}</strong></p>
        {call.sms && <div className={styles.simulatedSms}><strong>Simulated SMS — nothing was sent</strong><p lang={speechLanguage.bcp47}>{call.sms.text}</p><p>Shown once in this browser call. Keep the temporary sign-in private.</p></div>}
        <Link href="/login">Patient sign-in →</Link>
      </div>}
      {call?.status === 'ended' && <div className={styles.ended} role="alert"><h3>Call ended</h3><p>{call.alertId ? 'A nurse alert was created. Tell staff immediately or seek emergency care.' : 'Please ask the registration desk for help if needed.'}</p></div>}
      {message && <p className={styles.message} role="status">{message}</p>}
    </aside>
  </section>;
}
