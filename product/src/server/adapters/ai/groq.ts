// Groq as an optional AI provider (OpenAI-compatible chat completions; see chat-json.ts for the shared contract).
import { ChatJsonProvider, type ChatJsonOptions } from './chat-json';

export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';
export type GroqProviderOptions = ChatJsonOptions;

export class GroqProvider extends ChatJsonProvider {
  readonly name = 'groq' as const;
  protected readonly label = 'Groq';
  protected readonly endpoint = 'https://api.groq.com/openai/v1/chat/completions';

  protected headers() { return { Authorization: `Bearer ${this.options.apiKey}` }; }

  protected requestOptions() {
    return {
      max_completion_tokens: 1024,
      // gpt-oss models think before answering; little thinking keeps a kiosk turn fast.
      ...(this.options.model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
    };
  }
}
