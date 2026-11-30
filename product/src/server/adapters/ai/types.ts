import type { LanguageCode } from '../../../domain/languages';
import type { RegistrationField } from '../../../domain/registration';

export interface ExtractFieldsInput {
  exactText: string;
  language: LanguageCode;
  /** The field the patient was asked for, if any. */
  askedField: RegistrationField | null;
  /** When set (a correction), only this field may be returned. */
  onlyField: RegistrationField | null;
  /** Fields still empty; already-filled fields are only changed through a correction. */
  missingFields: RegistrationField[];
}

/** A proposed field. The domain re-validates every proposal; nothing here is trusted. */
export interface FieldProposal {
  field: RegistrationField;
  value: string;
  /** Words copied from the sentence that the value came from. */
  sourceWords: string;
}

export interface TranslateInput {
  text: string;
  from: LanguageCode;
  to: LanguageCode;
}

export type AiProviderName = 'claude' | 'groq';

export interface AiProvider {
  readonly name: AiProviderName;
  /** Never throws: returns null when the provider failed, timed out or refused (caller uses the rules). */
  extractFields(input: ExtractFieldsInput): Promise<FieldProposal[] | null>;
  /**
   * A faithful translation proposal for the bridge, or null on failure. Never used for a doctor's clinical
   * sentence; every result is shown labelled as a machine translation.
   */
  translate(input: TranslateInput): Promise<string | null>;
}
