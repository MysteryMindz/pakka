'use client';

import { useEffect, useRef, useState } from 'react';
import { postStt, type LanguageInfo } from '@/lib/client/api';
import { stopSpeaking, unlockAudio } from '@/lib/client/speak';

type RecognitionResult = ArrayLike<{ transcript: string }> & { isFinal?: boolean };
type Recognition = {
  lang: string;
  interimResults: boolean;
  continuous?: boolean;
  maxAlternatives?: number;
  onresult: ((event: { results: ArrayLike<RecognitionResult> }) => void) | null;
  onerror: ((event?: { error?: string }) => void) | null;
  onstart?: (() => void) | null;
  onend?: (() => void) | null;
  start: () => void;
  stop?: () => void;
  abort?: () => void;
};
type VoiceWindow = Window & typeof globalThis & {
  SpeechRecognition?: new () => Recognition;
  webkitSpeechRecognition?: new () => Recognition;
};

// `preparing` is optional: screens without a translated wording show their own `listening` text while the mic starts.
export interface MicLabels { speak: string; stop: string; listening: string; micUnavailable: string; notHeard: string; preparing?: string; }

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
  /** Listening has started (a tap or hands-free): the screen cancels anything about to be sent by itself. */
  onListening?: () => void;
  /**
   * Words heard so far, while the person is still speaking (a live preview; '' when listening ends). With server
   * speech the final words come from the server and may differ a little from the preview.
   */
  onInterim?: (text: string) => void;
}

type Mode = 'idle' | 'preparing' | 'recording' | 'listening' | 'sending';
// Share a temporary provider failure across turns/screens instead of failing the first try on each new mic.
let serverFallbackUntil = 0;
const maxRecordMs = 45_000;
/**
 * Quiet after the last word before listening ends by itself. People answering a form stop to think, remember a
 * number or take a breath: 1.5 s cut them off mid-answer, so it waits longer.
 */
const pauseMs = 3_000;
/** Server recording with no sound at all: give up after this long. */
const silentStartMs = 10_000;

/**
 * Joins recogniser segments into one answer. Some browsers (Chrome on Android) repeat everything heard so far in each
 * new segment; a segment that starts with the words already joined replaces them instead of repeating them.
 */
export function joinSegments(segments: string[]): string {
  let words = '';
  for (const segment of segments) {
    const text = segment.replace(/\s+/g, ' ').trim();
    if (!text) continue;
    words = !words || text.toLowerCase().startsWith(words.toLowerCase()) ? text : `${words} ${text}`;
  }
  return words;
}

function browserRecognizer(): (new () => Recognition) | null {
  if (typeof window === 'undefined') return null;
  const voiceWindow = window as VoiceWindow;
  return voiceWindow.SpeechRecognition ?? voiceWindow.webkitSpeechRecognition ?? null;
}

export default function MicButton({ language, labels, onTranscript, onUnavailable, onNotice, disabled, listenToken, onListening, onInterim }: Props) {
  const [mode, setMode] = useState<Mode>('idle');
  const recorder = useRef<MediaRecorder | null>(null);
  const tracks = useRef<MediaStream | null>(null);
  const stopMeter = useRef<(() => void) | null>(null);
  const mounted = useRef(true);
  const captureEpoch = useRef(0);
  const starting = useRef(false);
  const recognition = useRef<Recognition | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  /** Ends browser listening now and hands over the words heard so far. */
  const endListening = useRef<(() => void) | null>(null);
  const [heard, setHeardState] = useState('');
  /** Live words: shown in the caption bar and handed to the screen as a preview. */
  const interim = useRef(onInterim);
  interim.current = onInterim;
  const setHeard = (words: string) => { setHeardState(words); interim.current?.(words); };
  /** Microphone level 0–1, so people can see their voice is reaching Pakka while they speak. */
  const [level, setLevel] = useState(0);
  /** Browser recognition run beside a server recording, only for the live preview. */
  const preview = useRef<Recognition | null>(null);
  /** What the live preview heard during this recording: used if the server cannot transcribe it, so nobody repeats. */
  const previewWords = useRef('');
  /** A level meter for browser listening (the recogniser does not expose the sound). */
  const browserMeter = useRef<(() => void) | null>(null);

  useEffect(() => { mounted.current = true; return () => {
    mounted.current = false; captureEpoch.current += 1;
    if (timer.current) clearTimeout(timer.current);
    stopMeter.current?.();
    browserMeter.current?.();
    stopPreview();
    const listening = recognition.current;
    if (listening) { listening.onresult = null; listening.onerror = null; listening.onend = null; listening.abort?.(); }
    const media = recorder.current;
    if (media) { media.onstop = null; media.ondataavailable = null; if (media.state === 'recording') media.stop(); }
    tracks.current?.getTracks().forEach(track => track.stop());
  }; }, []);

  /** Starts the browser recogniser only to show words live while the server records; its words are never sent. */
  function startPreview() {
    const Constructor = browserRecognizer();
    if (!Constructor) return;
    try {
      const instance = new Constructor();
      instance.lang = language.bcp47; instance.interimResults = true; instance.continuous = true; instance.maxAlternatives = 1;
      instance.onresult = event => {
        if (preview.current !== instance) return;
        previewWords.current = joinSegments(Array.from(event.results).map(result => result[0]?.transcript ?? ''));
        setHeard(previewWords.current);
      };
      instance.onerror = () => undefined;
      instance.onend = () => { if (preview.current === instance) preview.current = null; };
      preview.current = instance;
      instance.start();
    } catch { preview.current = null; }
  }
  function stopPreview() {
    const instance = preview.current;
    preview.current = null;
    if (!instance) return;
    instance.onresult = null; instance.onerror = null; instance.onend = null;
    try { instance.abort?.(); } catch { /* already ended */ }
  }

  /** Watches the microphone's level on a stream and reports it (about 12 times a second). Returns the stop function. */
  function watchLevel(stream: MediaStream, onTick?: (loud: boolean) => void): (() => void) | null {
    const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AudioContextClass) return null;
    let context: AudioContext;
    try { context = new AudioContextClass(); } catch { return null; }
    if (context.state === 'suspended') void context.resume().catch(() => undefined);
    const analyser = context.createAnalyser();
    analyser.fftSize = 1024;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    const check = window.setInterval(() => {
      analyser.getByteTimeDomainData(samples);
      let sum = 0;
      for (const sample of samples) sum += ((sample - 128) / 128) ** 2;
      const rms = Math.sqrt(sum / samples.length);
      if (mounted.current) setLevel(Math.min(1, rms * 9));
      onTick?.(rms > 0.04);
    }, 80);
    return () => { window.clearInterval(check); if (mounted.current) setLevel(0); if (context.state !== 'closed') void context.close().catch(() => undefined); };
  }

  /** Browser listening has no stream of its own: open one only for the level meter (best effort). */
  async function meterForBrowser() {
    if (!navigator.mediaDevices?.getUserMedia) return;
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      if (!recognition.current) { stream.getTracks().forEach(track => track.stop()); return; }
      const stop = watchLevel(stream);
      browserMeter.current = () => { stop?.(); stream.getTracks().forEach(track => track.stop()); browserMeter.current = null; };
    } catch { /* no meter; the words still show */ }
  }

  /**
   * Browser recognition. Continuous, so the browser does not end the answer at the first short pause (it used to stop
   * after the first few words). Chrome on desktop often never marks a result final while it still hears room noise, so
   * interim words are kept too, and only a longer pause after speaking (or a tap on Stop) ends listening here and hands
   * over everything heard.
   */
  function listenInBrowser(): boolean {
    const Constructor = browserRecognizer();
    if (!Constructor) return false;
    // Pakka's own voice (or the silent unlock utterance) still queued can hold back the recogniser in Chrome.
    stopSpeaking();
    const instance = new Constructor();
    instance.lang = language.bcp47;
    instance.interimResults = true;
    instance.continuous = true;
    instance.maxAlternatives = 1;
    let words = '';
    let done = false;
    let retried = false;
    const started = Date.now();
    let quiet: ReturnType<typeof setTimeout> | null = null;
    const finish = (report: 'words' | 'unavailable' | 'silent') => {
      if (done) return;
      done = true;
      if (quiet) clearTimeout(quiet);
      if (timer.current) clearTimeout(timer.current);
      instance.onresult = null; instance.onerror = null; instance.onend = null;
      try { instance.abort?.(); } catch { /* already ended */ }
      if (recognition.current === instance) recognition.current = null;
      endListening.current = null;
      browserMeter.current?.();
      setHeard('');
      setMode('idle');
      if (!mounted.current) return;
      if (report === 'unavailable') onUnavailable(labels.micUnavailable);
      else if (words) onTranscript(words, null);
      else if (report === 'words') onNotice(labels.notHeard);
    };
    instance.onresult = event => {
      setMode('listening');
      const results = Array.from(event.results);
      words = joinSegments(results.map(result => result[0]?.transcript ?? ''));
      setHeard(words);
      // A final segment is only the end of a phrase, not of the answer: keep listening until the patient pauses.
      if (quiet) clearTimeout(quiet);
      quiet = setTimeout(() => finish('words'), pauseMs);
    };
    instance.onerror = event => {
      const blocked = event?.error === 'not-allowed' || event?.error === 'service-not-allowed' || event?.error === 'audio-capture';
      // Some engines end their first session immediately while the microphone is warming up.
      // Let onend retry it once; permission failures and a genuine long silence never loop.
      if (!blocked && !words && !retried && Date.now() - started < 2000) return;
      finish(blocked ? 'unavailable' : 'words');
    };
    instance.onstart = () => { if (!done && mounted.current) setMode('listening'); };
    instance.onend = () => {
      if (!done && !words && !retried && Date.now() - started < 2000) {
        retried = true;
        quiet = setTimeout(() => {
          if (done || !mounted.current) return;
          try { instance.start(); } catch { finish('words'); }
        }, 200);
        return;
      }
      finish('words');
    };
    recognition.current = instance;
    endListening.current = () => finish('silent');
    setMode('preparing');
    // Nothing heard for a while, or a very long answer: stop with what there is.
    timer.current = setTimeout(() => finish('words'), maxRecordMs);
    try { instance.start(); void meterForBrowser(); }
    catch {
      done = true;
      if (timer.current) clearTimeout(timer.current);
      endListening.current = null; recognition.current = null; setMode('idle');
      return false;
    }
    return true;
  }

  async function recordForServer(epoch: number): Promise<boolean> {
    let stream: MediaStream;
    try { stream = await navigator.mediaDevices.getUserMedia({ audio: true }); }
    catch { return false; }
    if (!mounted.current || epoch !== captureEpoch.current) { stream.getTracks().forEach(track => track.stop()); return true; }
    tracks.current = stream;
    const chunks: Blob[] = [];
    let media: MediaRecorder;
    try { media = new MediaRecorder(stream); }
    catch { stream.getTracks().forEach(track => track.stop()); return false; }
    media.ondataavailable = event => { if (event.data.size) chunks.push(event.data); };
    media.onstop = async () => {
      stream.getTracks().forEach(track => track.stop());
      stopMeter.current?.(); stopMeter.current = null;
      stopPreview();
      if (timer.current) clearTimeout(timer.current);
      if (!mounted.current || epoch !== captureEpoch.current) return;
      const audio = new Blob(chunks, { type: media.mimeType || 'audio/webm' });
      if (audio.size < 1024) { setMode('idle'); onNotice(labels.notHeard); return; }
      setMode('sending');
      const result = await postStt(audio, language.code).catch(() => ({ kind: 'fallback' as const }));
      if (!mounted.current || epoch !== captureEpoch.current) return;
      setHeard('');
      setMode('idle');
      if (result.kind === 'text') {
        if (result.text.trim()) onTranscript(result.text.trim(), result.language);
        else onNotice(labels.notHeard);
      } else if (result.kind === 'rejected') onNotice(labels.notHeard);
      else {
        serverFallbackUntil = Date.now() + 60_000;
        // The live preview already heard the words: use them instead of asking the person to say it all again.
        if (previewWords.current.trim()) onTranscript(previewWords.current.trim(), null);
        else if (listenInBrowser()) onNotice(labels.notHeard); // in the screen's language: listening again, so say it again
        else onUnavailable(labels.micUnavailable);
      }
    };
    recorder.current = media;
    try { media.start(); }
    catch { stream.getTracks().forEach(track => track.stop()); recorder.current = null; return false; }
    setMode('recording');
    setHeard('');
    previewWords.current = '';
    startPreview();
    timer.current = setTimeout(() => { if (media.state === 'recording') media.stop(); }, maxRecordMs);
    stopMeter.current = stopAfterPause(stream, media) ?? null;
    return true;
  }

  /** Ends the recording by itself once the patient has spoken and then paused, so nobody has to tap Stop. */
  function stopAfterPause(stream: MediaStream, media: MediaRecorder): (() => void) | undefined {
    const started = Date.now();
    let heardAt = 0;
    const stop = watchLevel(stream, loud => {
      if (media.state !== 'recording') return;
      const now = Date.now();
      if (loud) heardAt = now;
      // A pause after speaking, or nothing at all for a while.
      if ((heardAt && now - heardAt > pauseMs) || (!heardAt && now - started > silentStartMs)) media.stop();
    });
    return stop ?? undefined;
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
    stopSpeaking();
    if (mode === 'preparing' || starting.current) {
      captureEpoch.current += 1; starting.current = false;
      if (endListening.current) endListening.current();
      setMode('idle'); return;
    }
    if (mode === 'recording') { recorder.current?.stop(); return; }
    if (mode === 'listening') { if (endListening.current) endListening.current(); else setMode('idle'); return; }
    if (mode === 'sending') return;
    const epoch = ++captureEpoch.current;
    starting.current = true; setMode('preparing');
    onListening?.();
    try {
      const useServer = language.speech.serverStt && Date.now() >= serverFallbackUntil && 'MediaRecorder' in window && Boolean(navigator.mediaDevices?.getUserMedia);
      if (useServer && await recordForServer(epoch)) return;
      if (!mounted.current || epoch !== captureEpoch.current) return;
      if (listenInBrowser()) return;
      setMode('idle'); onUnavailable(labels.micUnavailable);
    } finally { if (epoch === captureEpoch.current) starting.current = false; }
  }

  const active = mode === 'preparing' || mode === 'recording' || mode === 'listening';
  // Five bars that follow the voice: the middle ones move most, like a level meter.
  const bars = [0.55, 0.8, 1, 0.8, 0.55].map(weight => Math.max(0.12, Math.min(1, level * weight * 1.4)));
  return <>
    <button type="button" className={active ? 'mic-button active' : 'mic-button'} onClick={() => void toggle()}
      disabled={disabled || mode === 'sending'} aria-pressed={active}>
      <span aria-hidden="true">{active ? '■' : '🎤'}</span> {active ? labels.stop : labels.speak}
      {active && <span className="mic-status" role="status">{mode === 'preparing' ? labels.preparing ?? labels.listening : heard ? `“${heard}”` : labels.listening}</span>}
    </button>
    {(active || mode === 'sending') && <div className="mic-live" aria-live="polite" data-testid="mic-live">
      <span className="mic-live-meter" aria-hidden="true">{bars.map((height, index) => <i key={index} style={{ transform: `scaleY(${height.toFixed(2)})` }} />)}</span>
      <span className="mic-live-words">{mode === 'preparing' ? (labels.preparing ?? labels.listening)
        : heard ? <>“{heard}”{mode === 'sending' ? ' …' : ''}</> : mode === 'sending' ? '…' : labels.listening}</span>
      {/* A mouse/touch shortcut to the same Stop as the mic button: hidden from screen readers and the Tab order so there is
          exactly one Stop control for assistive technology (the mic button itself). */}
      {mode !== 'sending' && <button type="button" className="mic-live-stop" onClick={() => void toggle()} aria-hidden="true" tabIndex={-1} title={labels.stop}>■</button>}
    </div>}
  </>;
}
