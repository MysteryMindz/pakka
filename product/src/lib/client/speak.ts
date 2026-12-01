// Spoken playback: server TTS (/api/tts) → browser speechSynthesis → text only.
// Audio is never the only channel: callers always show the same text on screen.
import { fetchTts, type LanguageInfo } from './api';

export type SpeakResult = 'server' | 'browser' | 'text-only' | 'blocked' | 'cancelled';

let unlocked = false;
let current: HTMLAudioElement | null = null;
let currentUrl: string | null = null;
let generation = 0;

/** Call from a tap handler. Browsers only allow sound after the user has interacted with the page. */
export function unlockAudio(): void {
  if (unlocked || typeof window === 'undefined') return;
  unlocked = true;
  try {
    // A silent utterance and a muted play() unlock both speech and <audio> on mobile browsers.
    if ('speechSynthesis' in window) window.speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(''), { volume: 0 }));
    const audio = new Audio();
    audio.muted = true;
    void audio.play().catch(() => undefined);
  } catch { /* nothing to unlock */ }
}

export const audioUnlocked = () => unlocked;

export function stopSpeaking(): void {
  generation += 1; // also invalidates audio/voices that are still downloading
  if (typeof window === 'undefined') return;
  current?.pause();
  current = null;
  if (currentUrl) { URL.revokeObjectURL(currentUrl); currentUrl = null; }
  if ('speechSynthesis' in window) window.speechSynthesis.cancel();
}

function loadVoices(): Promise<SpeechSynthesisVoice[]> {
  const synth = window.speechSynthesis;
  const voices = synth.getVoices();
  if (voices.length) return Promise.resolve(voices);
  return new Promise(resolve => {
    const done = () => { synth.removeEventListener('voiceschanged', done); clearTimeout(timer); resolve(synth.getVoices()); };
    const timer = setTimeout(done, 1500);
    synth.addEventListener('voiceschanged', done);
  });
}

/** Finds a browser voice for a BCP-47 tag such as `hi-IN`: exact match first, then the same language. */
export async function browserVoiceFor(bcp47: string): Promise<SpeechSynthesisVoice | null> {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return null;
  const voices = await loadVoices();
  const tag = bcp47.toLowerCase();
  const base = tag.split('-')[0];
  return voices.find(voice => voice.lang.toLowerCase().replace('_', '-') === tag)
    ?? voices.find(voice => voice.lang.toLowerCase().split(/[-_]/)[0] === base)
    ?? null;
}

function playBrowser(text: string, voice: SpeechSynthesisVoice, bcp47: string): Promise<boolean> {
  return new Promise(resolve => {
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.voice = voice;
    utterance.lang = bcp47;
    utterance.rate = 0.9;
    utterance.onend = () => resolve(true);
    utterance.onerror = () => resolve(false);
    window.speechSynthesis.speak(utterance);
    // Some browsers never fire onend for queued speech; treat a started utterance as success.
    setTimeout(() => resolve(true), 400);
  });
}

/**
 * Speaks `text` in a language. Returns how it was spoken, or `text-only` when no voice exists
 * (the caller then shows `ui.voiceUnavailable`). Returns `blocked` before the first user tap.
 */
export async function speak(text: string, language: Pick<LanguageInfo, 'code' | 'bcp47' | 'speech'>): Promise<SpeakResult> {
  if (typeof window === 'undefined' || !text.trim()) return 'text-only';
  if (!unlocked) return 'blocked';
  stopSpeaking();
  let requestGeneration = generation;
  if (language.speech.serverTts) {
    const audio = await fetchTts(text, language.code);
    if (requestGeneration !== generation) return 'cancelled';
    if (audio) {
      currentUrl = URL.createObjectURL(audio);
      current = new Audio(currentUrl);
      try { await current.play(); return requestGeneration === generation ? 'server' : 'cancelled'; }
      catch {
        if (requestGeneration !== generation) return 'cancelled';
        stopSpeaking(); requestGeneration = generation;
      }
    }
  }
  const voice = await browserVoiceFor(language.bcp47);
  if (requestGeneration !== generation) return 'cancelled';
  if (!voice) return 'text-only';
  const played = await playBrowser(text, voice, language.bcp47);
  return requestGeneration !== generation ? 'cancelled' : played ? 'browser' : 'text-only';
}

/**
 * Resolves once Pakka has stopped speaking (server audio ended and no browser speech queued), so hands-free listening
 * never records Pakka's own voice. Gives up after `maxMs`.
 */
export async function waitUntilSilent(maxMs = 30_000): Promise<void> {
  if (typeof window === 'undefined') return;
  const playing = () => (current !== null && !current.paused && !current.ended)
    || ('speechSynthesis' in window && (window.speechSynthesis.speaking || window.speechSynthesis.pending));
  const started = Date.now();
  while (playing() && Date.now() - started < maxMs) await new Promise(resolve => setTimeout(resolve, 150));
  // A short pause so the end of the sentence is not picked up by the microphone.
  await new Promise(resolve => setTimeout(resolve, 350));
}
