'use client';

import { useEffect, useRef, useState } from 'react';
import { postStt, type LanguageInfo } from '@/lib/client/api';
import { unlockAudio } from '@/lib/client/speak';

type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous?: boolean;
  maxAlternatives?: number;
  onresult: ((event: { results: { [index: number]: { [index: number]: { transcript: string } } } }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onend?: (() => void) | null;
  start: () => void;
  stop?: () => void;
  abort?: () => void;
};
type VoiceWindow = Window & typeof globalThis & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

export interface MicLabels { speak: string; stop: string; listening: string; micUnavailable: string; notHeard: string; }

interface Props {
  language: Pick<LanguageInfo, 'code' | 'bcp47' | 'speech'>;
  labels: MicLabels;
  /**
   * Recognised words, for the screen to show for review. A screen may send them after a visible countdown the patient
   * can stop (hands-free); it never sends them silently.
   */
  onTranscript: (text: string, sttLanguage: string | null) => void;
  /** Neither server nor browser recognition works: show the message and focus the text box. */
  onUnavailable: (message: string) => void;
  onNotice: (message: string) => void;
  disabled?: boolean;
  /** Hands-free: each new value starts listening without a tap (the screen waits until Pakka has finished speaking). */
  listenToken?: number;
}

type Mode = 'idle' | 'recording' | 'listening' | 'sending';
const maxRecordMs = 30_000;

function browserRecognizer(): (new () => Recognition) | null {
  if (typeof window === 'undefined') return null;
  const voiceWindow = window as VoiceWindow;
  return voiceWindow.SpeechRecognition ?? voiceWindow.webkitSpeechRecognition ?? null;
}

export default function MicButton({ language, labels, onTranscript, onUnavailable, onNotice, disabled, listenToken }: Props) {
  const [mode, setMode] = useState<Mode>('idle');
  const [serverFailed, setServerFailed] = useState(false);
  const recorder = useRef<MediaRecorder | null>(null);
  const recognition = useRef<Recognition | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => () => {
    if (timer.current) clearTimeout(timer.current);
    recognition.current?.abort?.();
    if (recorder.current?.state === 'recording') recorder.current.stop();
  }, []);

  // A different language resets the server-failure memory.
  useEffect(() => { setServerFailed(false); }, [language.code]);

  const useServer = language.speech.serverStt && !serverFailed && typeof window !== 'undefined'
    && 'MediaRecorder' in window && Boolean(navigator.mediaDevices?.getUserMedia);

  function listenInBrowser(): boolean {
    const Constructor = browserRecognizer();
    if (!Constructor) return false;
    const instance = new Constructor();
    instance.lang = language.bcp47;
    instance.interimResults = false;
    instance.continuous = false;
    instance.maxAlternatives = 1;
    let heard = false;
    instance.onresult = event => {
      const text = event.results[0]?.[0]?.transcript?.trim() ?? '';
      heard = Boolean(text);
      if (text) onTranscript(text, null);
      setMode('idle');
    };
    instance.onerror = event => {
      setMode('idle');
      if (event?.error === 'not-allowed' || event?.error === 'service-not-allowed' || event?.error === 'audio-capture') onUnavailable(labels.micUnavailable);
      else onNotice(labels.notHeard);
    };
    instance.onend = () => { setMode(current => (current === 'listening' ? 'idle' : current)); if (!heard) recognition.current = null; };
    recognition.current = instance;
    setMode('listening');
    try { instance.start(); }
    catch { setMode('idle'); return false; }
    return true;
  }

  async function recordForServer(): Promise<boolean> {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { return false; }
    const chunks: Blob[] = [];
    const media = new MediaRecorder(stream);
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    media.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());
      if (timer.current) clearTimeout(timer.current);
      const audio = new Blob(chunks, { type: media.mimeType || 'audio/webm' });
      if (audio.size < 1024) { setMode('idle'); onNotice(labels.notHeard); return; }
      setMode('sending');
      const result = await postStt(audio, language.code).catch(() => ({ kind: 'fallback' as const }));
      setMode('idle');
      if (result.kind === 'text') {
        if (result.text.trim()) onTranscript(result.text.trim(), result.language);
        else onNotice(labels.notHeard);
      } else if (result.kind === 'rejected') onNotice(labels.notHeard);
      else {
        // Server speech is off or failed: switch to the browser recogniser for the next try.
        setServerFailed(true);
        if (browserRecognizer()) onNotice(labels.notHeard);
        else onUnavailable(labels.micUnavailable);
      }
    };
    recorder.current = media;
    media.start();
    setMode('recording');
    timer.current = setTimeout(() => { if (media.state === 'recording') media.stop(); }, maxRecordMs);
    stopAfterPause(stream, media);
    return true;
  }

  /** Ends the recording by itself once the patient has spoken and then paused, so nobody has to tap Stop. */
  function stopAfterPause(stream: MediaStream, media: MediaRecorder) {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return;
    let context: AudioContext;
    try { context = new AudioContextClass(); } catch { return; }
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const started = Date.now();
    let heardAt = 0;
    const check = window.setInterval(() => {
      if (media.state !== 'recording') { window.clearInterval(check); void context.close().catch(() => undefined); return; }
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
      const loud = Math.sqrt(sum / samples.length) > 0.04;
      const now = Date.now();
      if (loud) heardAt = now;
      // 1.5 s quiet after speaking, or nothing at all for 8 s.
      if ((heardAt && now - heardAt > 1500) || (!heardAt && now - started > 8000)) media.stop();
    }, 100);
  }

  // Hands-free: listen when the screen asks (after Pakka has read the question out), if nothing else is going on.
  const lastToken = useRef(listenToken);
  useEffect(() => {
    if (listenToken === undefined || listenToken === lastToken.current) return;
    lastToken.current = listenToken;
    if (!disabled && mode === 'idle') void toggle();
    // toggle reads the latest state; only a new token should start listening.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [listenToken]);

  async function toggle() {
    unlockAudio();
    if (mode === 'recording') { recorder.current?.stop(); return; }
    if (mode === 'listening') { recognition.current?.stop?.(); setMode('idle'); return; }
    if (mode === 'sending') return;
    if (useServer && await recordForServer()) return;
    if (listenInBrowser()) return;
    onUnavailable(labels.micUnavailable);
  }

  const active = mode === 'recording' || mode === 'listening';
  return <button type="button" className={active ? 'mic-button active' : 'mic-button'} onClick={() => void toggle()}
    disabled={disabled || mode === 'sending'} aria-pressed={active}>
    <span aria-hidden="true">{active ? '■' : '🎤'}</span> {active ? labels.stop : labels.speak}
    {active && <span className="mic-status" role="status">{labels.listening}</span>}
  </button>;
}
