// Sarvam as an AI provider (https://docs.sarvam.ai, chat completions; OpenAI-compatible, post-trained on Indian
// languages). The same key also runs Sarvam speech (adapters/speech/sarvam.ts). See chat-json.ts for the contract.
import { ChatJsonProvider, type ChatJsonOptions } from './chat-json';

export const DEFAULT_SARVAM_MODEL = 'sarvam-105b';
export type SarvamProviderOptions = ChatJsonOptions;

export class SarvamProvider extends ChatJsonProvider {
  readonly name = 'sarvam' as const;
  protected readonly label = 'Sarvam';
  protected readonly endpoint = 'https://api.sarvam.ai/v1/chat/completions';

  protected headers() { return { 'api-subscription-key': this.options.apiKey }; }

  protected requestOptions() {
    // Thinking is on by default for sarvam-105b; off keeps a patient's turn fast and puts the JSON in `content`.
    return { max_tokens: 1024, reasoning_effort: null };
  }
}
