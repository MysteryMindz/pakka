import type { Page } from '@playwright/test';

/**
 * The test browser has no microphone. This stands in for the browser's speech recogniser: each time Pakka starts
 * listening (a tap, or hands-free after a question), it "hears" the next sentence queued with `queueSpeech`, waiting
 * up to 8 seconds like a person answering. With nothing queued it reports "no speech". Everything else is the real app.
 */
export async function fakeSpeech(page: Page) {
  await page.addInitScript(() => {
    const queue: string[] = [];
    const win = window as unknown as { __say: (text: string) => void; __listens: number };
    win.__say = text => { queue.push(text); };
    win.__listens = 0;
    class FakeRecognition {
      lang = 'en-IN'; interimResults = false; continuous = false; maxAlternatives = 1;
      onresult: ((event: unknown) => void) | null = null;
      onerror: ((event?: unknown) => void) | null = null;
      onend: (() => void) | null = null;
      private stopped = false;
      start() {
        win.__listens += 1;
        const started = Date.now();
        const poll = () => {
          if (this.stopped) { this.onend?.(); return; }
          const text = queue.shift();
          if (text) { this.onresult?.({ results: [[{ transcript: text }]] }); this.onend?.(); return; }
          if (Date.now() - started > 8000) { this.onerror?.({ error: 'no-speech' }); this.onend?.(); return; }
          setTimeout(poll, 50);
        };
        setTimeout(poll, 50);
      }
      stop() { this.stopped = true; }
      abort() { this.stopped = true; }
    }
    Object.assign(window, { SpeechRecognition: FakeRecognition, webkitSpeechRecognition: FakeRecognition });
  });
}

export async function queueSpeech(page: Page, text: string) {
  await page.evaluate(value => (window as unknown as { __say: (text: string) => void }).__say(value), text);
}
