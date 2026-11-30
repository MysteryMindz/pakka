// Optional Sarvam speech adapter (used only when SARVAM_API_KEY is set).
// API shapes checked against docs.sarvam.ai on 2026-11-29: speech-to-text (saaras:v4) and
// text-to-speech (bulbul:v3), header `api-subscription-key`, Odia is `od-IN`.
import { languageFromSarvam, languageInfo, type LanguageCode } from '../../../domain/languages';

const BASE_URL = 'https://api.sarvam.ai';

export class SpeechProviderError extends Error {
  constructor(message: string, readonly status: number | null = null) {
    super(message);
    this.name = 'SpeechProviderError';
  }
}

export interface Transcript { text: string; language: LanguageCode | null; }

export interface SpeechProvider {
  readonly name: 'sarvam';
  transcribe(audio: Blob, fileName: string, hint: LanguageCode | null): Promise<Transcript>;
  synthesize(text: string, language: LanguageCode): Promise<Uint8Array>;
  /** True while the provider is out of credits, rejecting the key or rate-limited: use browser speech meanwhile. */
  isResting?(): boolean;
}

export class SarvamSpeech implements SpeechProvider {
  readonly name = 'sarvam' as const;

  private restingUntil = 0;

  constructor(private readonly apiKey: string, private readonly fetchImpl: typeof fetch = fetch, private readonly timeoutMs = 15_000,
    private readonly now: () => number = Date.now) {}

  isResting(): boolean { return this.now() < this.restingUntil; }

  private async post(path: string, body: BodyInit, json: boolean): Promise<unknown> {
    let response: Response;
    try {
      response = await this.fetchImpl(`${BASE_URL}${path}`, {
        method: 'POST',
        headers: { 'api-subscription-key': this.apiKey, ...(json ? { 'content-type': 'application/json' } : {}) },
        body,
        signal: AbortSignal.timeout(this.timeoutMs),
      });
    } catch {
      throw new SpeechProviderError('Speech provider unreachable or timed out');
    }
    if (!response.ok) {
      // 401/402/403: key rejected or no credits (rest 10 minutes); 429: rate limited (30 seconds).
      const rest = [401, 402, 403].includes(response.status) ? 10 * 60_000 : response.status === 429 ? 30_000 : 0;
      if (rest) {
        this.restingUntil = this.now() + rest;
        console.warn(`Sarvam speech returned ${response.status}${response.status === 402 ? ' (no credits)' : ''}; browser speech for ${rest / 1000} s.`);
      }
      throw new SpeechProviderError(`Speech provider returned ${response.status}`, response.status);
    }
    try {
      return await response.json();
    } catch {
      throw new SpeechProviderError('Speech provider returned invalid JSON', response.status);
    }
  }

  async transcribe(audio: Blob, fileName: string, hint: LanguageCode | null): Promise<Transcript> {
    const form = new FormData();
    form.append('file', audio, fileName);
    form.append('model', 'saaras:v4');
    form.append('mode', 'transcribe');
    form.append('language_code', hint ? languageInfo[hint].sarvamCode : 'unknown');
    const data = await this.post('/speech-to-text', form, false) as { transcript?: unknown; language_code?: unknown };
    if (typeof data.transcript !== 'string') throw new SpeechProviderError('Speech provider returned no transcript');
    return {
      text: data.transcript.trim(),
      language: typeof data.language_code === 'string' ? languageFromSarvam(data.language_code) : null,
    };
  }

  async synthesize(text: string, language: LanguageCode): Promise<Uint8Array> {
    const data = await this.post('/text-to-speech', JSON.stringify({
      text,
      language_code: languageInfo[language].sarvamCode,
      model: 'bulbul:v3',
      pace: 0.9,
      output_audio_codec: 'wav',
    }), true) as { audios?: unknown };
    if (!Array.isArray(data.audios) || data.audios.length === 0 || !data.audios.every(item => typeof item === 'string')) {
      throw new SpeechProviderError('Speech provider returned no audio');
    }
    // Sarvam's own SDK example joins the parts before decoding.
    return new Uint8Array(Buffer.from((data.audios as string[]).join(''), 'base64'));
  }
}

/** Languages Sarvam supports for each direction (from the docs); all prototype languages are covered. */
export function sarvamSupports(language: LanguageCode): { stt: boolean; tts: boolean } {
  return { stt: Boolean(languageInfo[language].sarvamCode), tts: Boolean(languageInfo[language].sarvamCode) };
}
