import Anthropic from '@anthropic-ai/sdk';
import { betaZodOutputFormat } from '@anthropic-ai/sdk/helpers/beta/zod';
import * as z from 'zod/v4';
import { languageInfo } from '../../../domain/languages';
import { registrationFields } from '../../../domain/registration';
import { EXTRACTION_PROMPT, FORM_PROMPT, TRANSLATE_PROMPT } from './prompts';
import type { AiProvider, ExtractFieldsInput, FieldProposal, FormFieldProposal, ProposeFormInput, TranslateInput } from './types';

const FormSchema = z.object({
  fields: z.array(z.object({ fieldId: z.string(), value: z.string(), sourceWords: z.string() })),
});

const ExtractionSchema = z.object({
  fields: z.array(z.object({
    field: z.enum(registrationFields),
    value: z.string(),
    sourceWords: z.string(),
  })),
});

// Stable text first so the prefix can be cached; the sentence goes in the user turn as data.
const SYSTEM_PROMPT = EXTRACTION_PROMPT;

const TranslationSchema = z.object({ translation: z.string() });

export interface ClaudeProviderOptions {
  apiKey: string;
  model: string;
  timeoutMs?: number;
}

export class ClaudeProvider implements AiProvider {
  readonly name = 'claude' as const;
  private readonly client: Anthropic;

  constructor(private readonly options: ClaudeProviderOptions) {
    this.client = new Anthropic({ apiKey: options.apiKey, timeout: options.timeoutMs ?? 8_000, maxRetries: 0 });
  }

  async extractFields(input: ExtractFieldsInput): Promise<FieldProposal[] | null> {
    const request = {
      language: languageInfo[input.language].name,
      askedField: input.askedField,
      onlyField: input.onlyField,
      fieldsStillEmpty: input.missingFields,
      sentence: input.exactText,
    };
    try {
      const response = await this.client.beta.messages.parse({
        model: this.options.model,
        max_tokens: 1024,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: betaZodOutputFormat(ExtractionSchema) },
        system: [{ type: 'text', text: SYSTEM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: JSON.stringify(request) }],
      });
      if (response.stop_reason !== 'end_turn' || !response.parsed_output) return null;
      const allowed = input.onlyField ? [input.onlyField] : input.missingFields;
      return response.parsed_output.fields.filter(item => allowed.includes(item.field));
    } catch (error) {
      if (error instanceof Anthropic.APIError) {
        console.warn(`Claude extraction failed (${error.status ?? 'network'}); using rule-based parsing.`);
      } else {
        console.warn('Claude extraction failed; using rule-based parsing.');
      }
      return null;
    }
  }

  async proposeFormFields(input: ProposeFormInput): Promise<FormFieldProposal[] | null> {
    try {
      const response = await this.client.beta.messages.parse({
        model: this.options.model,
        max_tokens: 1024,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: betaZodOutputFormat(FormSchema) },
        system: [{ type: 'text', text: FORM_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: JSON.stringify({ language: languageInfo[input.language].name, fields: input.fields, answer: input.exactText }) }],
      });
      if (response.stop_reason !== 'end_turn' || !response.parsed_output) return null;
      const allowed = new Set(input.fields.map(field => field.id));
      return response.parsed_output.fields.filter(item => allowed.has(item.fieldId));
    } catch (error) {
      console.warn(`Claude form extraction failed (${error instanceof Anthropic.APIError ? error.status ?? 'network' : 'error'}); using rule-based parsing.`);
      return null;
    }
  }

  async translate(input: TranslateInput): Promise<string | null> {
    try {
      const response = await this.client.beta.messages.parse({
        model: this.options.model,
        max_tokens: 1024,
        betas: ['server-side-fallback-2026-07-01'],
        fallbacks: 'default',
        output_config: { effort: 'low', format: betaZodOutputFormat(TranslationSchema) },
        system: [{ type: 'text', text: TRANSLATE_PROMPT, cache_control: { type: 'ephemeral' } }],
        messages: [{ role: 'user', content: JSON.stringify({ from: languageInfo[input.from].name, to: languageInfo[input.to].name, sentence: input.text }) }],
      });
      if (response.stop_reason !== 'end_turn' || !response.parsed_output) return null;
      const translation = response.parsed_output.translation.trim();
      return translation && translation.length <= 2000 ? translation : null;
    } catch (error) {
      console.warn(`Claude translation failed (${error instanceof Anthropic.APIError ? error.status ?? 'network' : 'error'}); showing the original words.`);
      return null;
    }
  }
}
