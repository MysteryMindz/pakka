import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// These tests always exercise the keyless (demo) path, even on a machine that has keys set.
function clearProviders() {
  const g = globalThis as Record<string, unknown>;
  delete g.pakkaAi; delete g.pakkaSpeech; delete g.pakkaTurns;
}

beforeEach(() => {
  vi.stubEnv('ANTHROPIC_API_KEY', '');
  vi.stubEnv('SARVAM_API_KEY', '');
  vi.stubEnv('PAKKA_AUTH_ENFORCE', '');
  vi.stubEnv('PAKKA_DATA_MODE', '');
  clearProviders();
});
afterEach(() => { vi.unstubAllEnvs(); clearProviders(); });

describe('voice and language endpoints without keys', () => {
  it('GET /api/config reports demo mode and never exposes keys', async () => {
    const { GET } = await import('../../src/app/api/config/route');
    const body = await GET().json();
    expect(body).toEqual({ demoMode: true, dataMode: 'synthetic', authEnforced: true, providers: { ai: 'rules', stt: 'browser', tts: 'browser' } });
  });

  it('GET /api/languages lists en, hi, ta with review status and no server speech', async () => {
    const { GET } = await import('../../src/app/api/languages/route');
    const body = await GET().json() as { default: string; languages: { code: string; bcp47: string; status: string; speech: unknown }[] };
    expect(body.default).toBe('en');
    expect(body.languages.map(item => [item.code, item.bcp47, item.status])).toEqual([
      ['en', 'en-IN', 'reviewed'], ['hi', 'hi-IN', 'reviewed'], ['ta', 'ta-IN', 'reviewed'],
    ]);
    expect(body.languages[1].speech).toEqual({ serverStt: false, serverTts: false });
  });

  it('GET /api/i18n/[code] returns UI text and 404s unknown codes', async () => {
    const { GET } = await import('../../src/app/api/i18n/[code]/route');
    const ok = await GET(new Request('http://localhost/api/i18n/ta'), { params: Promise.resolve({ code: 'ta' }) });
    expect(((await ok.json()) as { ui: Record<string, string> }).ui.send).toBe('அனுப்பு');
    const missing = await GET(new Request('http://localhost/api/i18n/te'), { params: Promise.resolve({ code: 'te' }) });
    expect(missing.status).toBe(404);
  });

  it('POST /api/stt returns 501 and GET /api/tts returns 204 so the browser takes over', async () => {
    const stt = await import('../../src/app/api/stt/route');
    const sttResponse = await stt.POST(new Request('http://localhost/api/stt', { method: 'POST', body: new FormData() }));
    expect(sttResponse.status).toBe(501);
    expect(await sttResponse.json()).toMatchObject({ provider: 'none' });
    const tts = await import('../../src/app/api/tts/route');
    expect((await tts.GET(new Request('http://localhost/api/tts?lang=hi&text=%E0%A4%A8%E0%A4%AE%E0%A4%B8%E0%A5%8D%E0%A4%A4%E0%A5%87'))).status).toBe(204);
    expect((await tts.GET(new Request('http://localhost/api/tts?lang=xx&text=hi'))).status).toBe(400);
  });

  it('POST /api/stt hands the provider a plain audio type, not Chrome\'s "audio/webm;codecs=opus" that Sarvam refuses', async () => {
    const seen: string[] = [];
    (globalThis as Record<string, unknown>).pakkaSpeech = { name: 'sarvam', transcribe: async (audio: Blob) => { seen.push(audio.type); return { text: 'hello', language: 'en' }; } };
    const form = new FormData();
    form.append('audio', new Blob([new Uint8Array(4096)], { type: 'audio/webm;codecs=opus' }), 'speech.webm');
    form.append('languageHint', 'en');
    const stt = await import('../../src/app/api/stt/route');
    const response = await stt.POST(new Request('http://localhost/api/stt', { method: 'POST', body: form }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ text: 'hello' });
    expect(seen).toEqual(['audio/webm']);
  });
});
