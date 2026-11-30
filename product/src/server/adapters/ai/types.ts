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

/** One form field the AI may fill (domain/forms.ts). */
export interface FormFieldSpec { id: string; kind: string; label: string }
export interface ProposeFormInput { exactText: string; language: LanguageCode; fields: FormFieldSpec[] }
/** A proposed form answer. The domain checks it against the patient's words (form-extract `supported`). */
export interface FormFieldProposal { fieldId: string; value: string; sourceWords: string }

export type AiProviderName = 'claude' | 'groq' | 'sarvam';

export interface AiProvider {
  readonly name: AiProviderName;
  /** Never throws: returns null when the provider failed, timed out or refused (caller uses the rules). */
  extractFields(input: ExtractFieldsInput): Promise<FieldProposal[] | null>;
  /**
   * A faithful translation proposal for the bridge, or null on failure. Never used for a doctor's clinical
   * sentence; every result is shown labelled as a machine translation.
   */
  translate(input: TranslateInput): Promise<string | null>;
  /** Form answers proposed from one spoken answer, or null on failure (the caller uses the rules alone). */
  proposeFormFields?(input: ProposeFormInput): Promise<FormFieldProposal[] | null>;
  /** One JSON-mode reply for the staff assistant (instructions + data), or null on failure. The caller checks it. */
  assistJson?(system: string, data: unknown): Promise<unknown | null>;
}
