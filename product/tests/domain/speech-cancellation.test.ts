import { afterEach, describe, expect, it, vi } from 'vitest';

vi.mock('../../src/lib/client/api', () => ({ fetchTts: vi.fn() }));
import { fetchTts } from '../../src/lib/client/api';

afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); vi.clearAllMocks(); });

describe('speech cancellation while server audio is still loading', () => {
  it('does not start an old reply over a microphone after Stop was requested', async () => {
    const played: string[] = [];
    class AudioStub {
      muted = false; paused = true; ended = false;
      constructor(readonly src = '') {}
      async play() { this.paused = false; if (this.src) played.push(this.src); }
      pause() { this.paused = true; }
    }
    vi.stubGlobal('window', {});
    vi.stubGlobal('Audio', AudioStub);
    let finish!: (value: Blob) => void;
    vi.mocked(fetchTts).mockReturnValue(new Promise(resolve => { finish = resolve; }));
    const { speak, stopSpeaking, unlockAudio } = await import('../../src/lib/client/speak');
    unlockAudio();
    const pending = speak('What is your name?', { code: 'en', bcp47: 'en-IN', speech: { serverStt: true, serverTts: true } });
    stopSpeaking(); // the patient has tapped Speak while the question is still downloading
    finish(new Blob(['fake audio'], { type: 'audio/wav' }));
    expect(await pending).toBe('cancelled');
    expect(played).toEqual([]);
  });
});
