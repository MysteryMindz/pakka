import { describe, expect, it } from 'vitest';
import { SarvamSpeech, SpeechProviderError } from '../../src/server/adapters/speech/sarvam';

function fakeFetch(status: number, body: unknown, seen: { url?: string; init?: RequestInit }) {
  return (async (url: string | URL | Request, init?: RequestInit) => {
    seen.url = String(url);
    seen.init = init;
    return new Response(JSON.stringify(body), { status, headers: { 'content-type': 'application/json' } });
  }) as typeof fetch;
}

describe('Sarvam speech adapter (no network)', () => {
  it('sends audio with the language hint and maps the detected language back', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const speech = new SarvamSpeech('test-key', fakeFetch(200, { transcript: ' मेरा नाम रमेश है ', language_code: 'hi-IN' }, seen));
    const result = await speech.transcribe(new Blob([new Uint8Array(2048)], { type: 'audio/webm' }), 'speech.webm', 'hi');
    expect(result).toEqual({ text: 'मेरा नाम रमेश है', language: 'hi' });
    expect(seen.url).toBe('https://api.sarvam.ai/speech-to-text');
    expect((seen.init?.headers as Record<string, string>)['api-subscription-key']).toBe('test-key');
    const form = seen.init?.body as FormData;
    expect(form.get('model')).toBe('saaras:v4');
    expect(form.get('language_code')).toBe('hi-IN');
  });

  it('asks for auto-detection without a hint and ignores languages outside the prototype', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const speech = new SarvamSpeech('k', fakeFetch(200, { transcript: 'ନମସ୍କାର', language_code: 'od-IN' }, seen));
    const result = await speech.transcribe(new Blob([new Uint8Array(2048)], { type: 'audio/wav' }), 'speech.wav', null);
    expect((seen.init?.body as FormData).get('language_code')).toBe('unknown');
    expect(result.language).toBeNull();
  });

  it('decodes synthesized audio and reports provider errors', async () => {
    const seen: { url?: string; init?: RequestInit } = {};
    const wav = Buffer.from('RIFF....WAVE').toString('base64');
    const audio = await new SarvamSpeech('k', fakeFetch(200, { audios: [wav] }, seen)).synthesize('வணக்கம்', 'ta');
    expect(Buffer.from(audio).toString()).toBe('RIFF....WAVE');
    expect(JSON.parse(String(seen.init?.body))).toMatchObject({ language_code: 'ta-IN', model: 'bulbul:v3', text: 'வணக்கம்' });
    await expect(new SarvamSpeech('k', fakeFetch(403, { error: {} }, {})).synthesize('hi', 'en')).rejects.toBeInstanceOf(SpeechProviderError);
  });
});
