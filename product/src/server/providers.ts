// Process-wide provider instances, built from environment keys. With no keys every getter returns
// null and Pakka runs on rules and browser speech.
import { ClaudeProvider } from './adapters/ai/claude';
import type { AiProvider } from './adapters/ai/types';
import { SarvamSpeech, type SpeechProvider } from './adapters/speech/sarvam';
import { providerConfig } from './config';
import { registrationService } from './registration-demo';
import { RegistrationTurns } from './registration-turns';

const globalProviders = globalThis as typeof globalThis & {
  pakkaAi?: AiProvider | null;
  pakkaSpeech?: SpeechProvider | null;
  pakkaTurns?: RegistrationTurns;
};

export function aiProvider(): AiProvider | null {
  if (globalProviders.pakkaAi === undefined) {
    const config = providerConfig();
    globalProviders.pakkaAi = config.anthropicApiKey
      ? new ClaudeProvider({ apiKey: config.anthropicApiKey, model: config.aiModel })
      : null;
  }
  return globalProviders.pakkaAi;
}

export function speechProvider(): SpeechProvider | null {
  if (globalProviders.pakkaSpeech === undefined) {
    const config = providerConfig();
    globalProviders.pakkaSpeech = config.sarvamApiKey ? new SarvamSpeech(config.sarvamApiKey) : null;
  }
  return globalProviders.pakkaSpeech;
}

export function registrationTurns(): RegistrationTurns {
  if (!globalProviders.pakkaTurns) globalProviders.pakkaTurns = new RegistrationTurns(registrationService(), aiProvider());
  return globalProviders.pakkaTurns;
}
