// Groq as the optional AI provider (OpenAI-compatible chat completions over fetch; no extra dependency).
// Same contract as the Claude adapter: a proposal only, every reply checked against a schema, never throws. On any
// failure (timeout, HTTP error, bad JSON, wrong shape) it returns null and Pakka uses its rules instead.
import * as z from 'zod/v4';
import { languageInfo } from '../../../domain/languages';
import { registrationFields } from '../../../domain/registration';
import { EXTRACTION_PROMPT, FORM_PROMPT, TRANSLATE_PROMPT } from './prompts';
import type { AiProvider, ExtractFieldsInput, FieldProposal, FormFieldProposal, ProposeFormInput, TranslateInput } from './types';

const FormSchema = z.object({ fields: z.array(z.object({ fieldId: z.string(), value: z.string(), sourceWords: z.string() })) });
const FORM_JSON = `${FORM_PROMPT}

Reply with JSON only, exactly this shape: {"fields":[{"fieldId":"...","value":"...","sourceWords":"..."}]}`;

const ENDPOINT = 'https://api.groq.com/openai/v1/chat/completions';
export const DEFAULT_GROQ_MODEL = 'openai/gpt-oss-120b';

const ExtractionSchema = z.object({
  fields: z.array(z.object({ field: z.enum(registrationFields), value: z.string(), sourceWords: z.string() })),
});
const TranslationSchema = z.object({ translation: z.string() });

// JSON mode needs the reply's shape spelled out in the instructions.
const EXTRACTION_JSON = `${EXTRACTION_PROMPT}

Reply with JSON only, exactly this shape: {"fields":[{"field":"name|age|sex|mobile|location|problem|duration","value":"...","sourceWords":"..."}]}`;
const TRANSLATE_JSON = `${TRANSLATE_PROMPT}

Reply with JSON only, exactly this shape: {"translation":"..."}`;

export interface GroqProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs?: number;
  /** For tests. */
  fetchImpl?: typeof fetch;
}

export class GroqProvider implements AiProvider {
  readonly name = 'groq' as const;

  constructor(private readonly options: GroqProviderOptions) {}

  /** One JSON-mode request; the parsed object, or null on any failure. */
  private async complete(system: string, user: unknown, label: string): Promise<unknown | null> {
    const fetchImpl = this.options.fetchImpl ?? fetch;
    try {
      const response = await fetchImpl(ENDPOINT, {
        method: 'POST',
        headers: { Authorization: `Bearer ${this.options.apiKey}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          model: this.options.model,
          temperature: 0,
          max_completion_tokens: 1024,
          // gpt-oss models think before answering; little thinking keeps a kiosk turn fast.
          ...(this.options.model.startsWith('openai/gpt-oss') ? { reasoning_effort: 'low' } : {}),
          response_format: { type: 'json_object' },
          messages: [{ role: 'system', content: system }, { role: 'user', content: JSON.stringify(user) }],
        }),
        signal: AbortSignal.timeout(this.options.timeoutMs ?? 8_000),
      });
      if (!response.ok) {
        console.warn(`Groq ${label} failed (${response.status}); using the rule-based path.`);
        return null;
      }
      const data = await response.json() as { choices?: { finish_reason?: string; message?: { content?: string } }[] };
      const choice = data.choices?.[0];
      if (choice?.finish_reason !== 'stop' || typeof choice.message?.content !== 'string') return null;
      return JSON.parse(choice.message.content);
    } catch (error) {
      console.warn(`Groq ${label} failed (${error instanceof Error && error.name === 'TimeoutError' ? 'timeout' : 'network or reply'}); using the rule-based path.`);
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

  async translate(input: TranslateInput): Promise<string | null> {
    const reply = await this.complete(TRANSLATE_JSON,
      { from: languageInfo[input.from].name, to: languageInfo[input.to].name, sentence: input.text }, 'translation');
    const parsed = TranslationSchema.safeParse(reply);
    if (!parsed.success) return null;
    const translation = parsed.data.translation.trim();
    return translation && translation.length <= 2000 ? translation : null;
  }
}
