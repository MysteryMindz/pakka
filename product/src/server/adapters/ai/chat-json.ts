// Shared base for AI providers with an OpenAI-compatible chat completions API (Groq, Sarvam): one JSON-mode request
// per call over fetch, no extra dependency. Same contract as the Claude adapter: a proposal only, every reply checked
// against a schema, never throws. On any failure (timeout, HTTP error, bad JSON, wrong shape) it returns null, and the
// caller tries the next provider or uses its rules.
import * as z from 'zod/v4';
import { languageInfo } from '../../../domain/languages';
import { registrationFields } from '../../../domain/registration';
import { EXTRACTION_PROMPT, FORM_PROMPT, TRANSLATE_PROMPT } from './prompts';
import type { AiProvider, AiProviderName, ExtractFieldsInput, FieldProposal, FormFieldProposal, ProposeFormInput, TranslateInput } from './types';

const ExtractionSchema = z.object({
  fields: z.array(z.object({ field: z.enum(registrationFields), value: z.string(), sourceWords: z.string() })),
});
const FormSchema = z.object({ fields: z.array(z.object({ fieldId: z.string(), value: z.string(), sourceWords: z.string() })) });
const TranslationSchema = z.object({ translation: z.string() });

// JSON mode needs the reply's shape spelled out in the instructions.
export const EXTRACTION_JSON = `${EXTRACTION_PROMPT}

Reply with JSON only, exactly this shape: {"fields":[{"field":"name|age|sex|mobile|location|problem|duration","value":"...","sourceWords":"..."}]}`;
export const FORM_JSON = `${FORM_PROMPT}

Reply with JSON only, exactly this shape: {"fields":[{"fieldId":"...","value":"...","sourceWords":"..."}]}`;
export const TRANSLATE_JSON = `${TRANSLATE_PROMPT}

Reply with JSON only, exactly this shape: {"translation":"..."}`;

export interface ChatJsonOptions {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  /** For tests. */
  fetchImpl?: typeof fetch;
}

export abstract class ChatJsonProvider implements AiProvider {
  abstract readonly name: AiProviderName;
  /** Shown in log lines, e.g. "Groq". */
  protected abstract readonly label: string;
  protected abstract readonly endpoint: string;

  /** After "no credits", a rejected key or a rate limit, skip this provider for a while instead of asking every turn. */
  private restingUntil = 0;

  constructor(protected readonly options: ChatJsonOptions, private readonly now: () => number = Date.now) {}

  protected abstract headers(): Record<string, string>;
  /** Provider-specific body fields (token limit, reasoning setting). */
  protected abstract requestOptions(): Record<string, unknown>;

  /** One JSON-mode request; the parsed object, or null on any failure. */
  protected async complete(system: string, user: unknown, what: string): Promise<unknown | null> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    if (this.now() < this.restingUntil) return null;
    try {
      const response = await fetchImpl(this.endpoint, {
        method: 'POST',
        headers: { ...this.headers(), 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.options.model,
          temperature: 0,
          ...this.requestOptions(),
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(user) }],
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 8_000),
      });
      if (!response.ok) {
        // 401/402/403: key rejected or no credits left (10 minutes); 429: rate limited (30 seconds).
        const rest = [401, 402, 403].includes(response.status) ? 10 * 60_000 : response.status === 429 ? 30_000 : 0;
        if (rest) this.restingUntil = this.now() + rest;
        console.warn(`${this.label} ${what} failed (${response.status}${response.status === 402 ? ': no credits' : ''}); using the next provider or the rules${rest ? ` for ${rest / 1000} s` : ''}.`);
        return null;
      }
      const data = await response.json() as { choices?: { finish_reason?: string; message?: { content?: string | null } }[] };
      const choice = data.choices?.[0];
      if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string') return null;
      return JSON.parse(choice.message.content);
    } catch (error) {
      console.warn(`${this.label} ${what} failed (${error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network or reply'}); using the next provider or the rules.`);
      return null;
    }
  }

  async extractFields(input: ExtractFieldsInput): Promise<FieldProposal[] | null> {
    const reply = await this.complete(EXTRACTION_JSON, {
      language: languageInfo[input.language].name,
      askedField: input.askedField,
      onlyField: input.onlyField,
      fieldsStillEmpty: input.missingFields,
      sentence: input.exactText,
    }, 'extraction');
    const parsed = ExtractionSchema.safeParse(reply);
    if (!parsed.success) return null;
    const allowed = input.onlyField ? [input.onlyField] : input.missingFields;
    return parsed.data.fields.filter(item => allowed.includes(item.field));
  }

  async proposeFormFields(input: ProposeFormInput): Promise<FormFieldProposal[] | null> {
    const reply = await this.complete(FORM_JSON, { language: languageInfo[input.language].name, fields: input.fields, answer: input.exactText }, 'form extraction');
    const parsed = FormSchema.safeParse(reply);
    if (!parsed.success) return null;
    const allowed = new Set(input.fields.map(field => field.id));
    return parsed.data.fields.filter(item => allowed.has(item.fieldId));
  }

  async assistJson(system: string, data: unknown): Promise<unknown | null> {
    return this.complete(system, data, 'assistant');
  }

  async translate(input: TranslateInput): Promise<string | null> {
    const reply = await this.complete(TRANSLATE_JSON,
      { from: languageInfo[input.from].name, to: languageInfo[input.to].name, sentence: input.text }, 'translation');
    const parsed = TranslationSchema.safeParse(reply);
    if (!parsed.success) return null;
    const translation = parsed.data.translation.trim();
    return translation && translation.length <= 2000 ? translation : null;
  }
}
