// Several AI providers in order of preference (for example Sarvam, then Groq). Each call tries them in turn and uses
// the first answer; when every provider fails, the caller gets null and uses its rules. Nothing here is trusted more
// than a single provider: every answer is still checked by the domain against the patient's words.
import type { AiProvider, AiProviderName, ExtractFieldsInput, FieldProposal, FormFieldProposal, ProposeFormInput, TranslateInput } from './types';

export class FallbackAiProvider implements AiProvider {
  private used: AiProviderName;

  constructor(private readonly providers: readonly AiProvider[]) {
    if (!providers.length) throw new Error('FallbackAiProvider needs at least one provider');
    this.used = providers[0].name;
  }

  /** The provider that gave the most recent answer (shown as the turn's extractor). */
  get name(): AiProviderName { return this.used; }

  private async first<T>(call: (provider: AiProvider) => Promise<T | null> | undefined): Promise<T | null> {
    for (const provider of this.providers) {
      const result = await call(provider)?.catch(() => null);
      if (result !== null && result !== undefined) { this.used = provider.name; return result; }
    }
    return null;
  }

  extractFields(input: ExtractFieldsInput): Promise<FieldProposal[] | null> {
    return this.first(provider => provider.extractFields(input));
  }

  translate(input: TranslateInput): Promise<string | null> {
    return this.first(provider => provider.translate(input));
  }

  assistJson(system: string, data: unknown): Promise<unknown | null> {
    return this.first(provider => provider.assistJson?.(system, data));
  }

  proposeFormFields(input: ProposeFormInput): Promise<FormFieldProposal[] | null> {
    return this.first(provider => provider.proposeFormFields?.(input));
  }
}
