// Barge-in: while Pakka reads an answer out, a person who starts talking stops it, the way people interrupt each
// other. The microphone is opened with echo cancellation so Pakka's own voice is mostly removed, and only a steady
// voice (about a quarter of a second above the room's level) counts. Nothing is recorded or sent: the level is
// measured in the browser and the stream is closed as soon as Pakka stops or the person speaks.

export interface BargeInWatch { stop: () => void }

const SUSTAIN_MS = 260;
const CALIBRATE_MS = 350;

export async function watchForBargeIn(onSpeech: () => void): Promise<BargeInWatch> {
  const none = { stop: () => undefined };
  if (typeof window === 'undefined' || !navigator.mediaDevices?.getUserMedia) return none;
  const AudioContextClass = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
  if (!AudioContextClass) return none;
  let stream: MediaStream;
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: false } });
  } catch { return none; }
  const context = new AudioContextClass();
  const source = context.createMediaStreamSource(stream);
  const analyser = context.createAnalyser();
  analyser.fftSize = 1024;
  source.connect(analyser);
  const samples = new Float32Array(analyser.fftSize);
  let stopped = false;
  let frame = 0;
  let floor = 0;
  let calibrated = 0;
  let loudSince = 0;
  const started = performance.now();

  const stop = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(frame);
    stream.getTracks().forEach(track => track.stop());
    void context.close().catch(() => undefined);
  };

  const tick = (now: number) => {
    if (stopped) return;
    analyser.getFloatTimeDomainData(samples);
    let sum = 0;
    for (const value of samples) sum += value * value;
    const level = Math.sqrt(sum / samples.length);
    if (now - started < CALIBRATE_MS) { floor += level; calibrated += 1; frame = requestAnimationFrame(tick); return; }
    const room = calibrated ? floor / calibrated : 0.01;
    const threshold = Math.max(0.035, room * 3.2);
    if (level > threshold) {
      loudSince ||= now;
      if (now - loudSince >= SUSTAIN_MS) { stop(); onSpeech(); return; }
    } else loudSince = 0;
    frame = requestAnimationFrame(tick);
  };
  frame = requestAnimationFrame(tick);
  return { stop };
}
