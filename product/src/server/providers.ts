// Process-wide provider instances, built from environment keys. With no keys every getter returns
// null and Pakka runs on rules and browser speech.
import { ClaudeProvider } from './adapters/ai/claude';
import { GroqProvider } from './adapters/ai/groq';
import type { AiProvider } from './adapters/ai/types';
import { SarvamSpeech, type SpeechProvider } from './adapters/speech/sarvam';
import { BridgeService } from './bridge-service';
import { aiProviderName, providerConfig } from './config';
import { registrationService } from './registration-demo';
import { RegistrationTurns } from './registration-turns';

const globalProviders = globalThis as typeof globalThis & {
  pakkaAi?: AiProvider | null;
  pakkaSpeech?: SpeechProvider | null;
  pakkaTurns?: RegistrationTurns;
  pakkaBridge?: BridgeService;
};

export function bridgeService(): BridgeService {
  if (!globalProviders.pakkaBridge) globalProviders.pakkaBridge = new BridgeService(aiProvider());
  return globalProviders.pakkaBridge;
}

export function aiProvider(): AiProvider | null {
  if (globalProviders.pakkaAi === undefined) {
    const config = providerConfig();
    const name = aiProviderName(config);
    globalProviders.pakkaAi = name === 'claude' ? new ClaudeProvider({ apiKey: config.anthropicApiKey!, model: config.aiModel })
      : name === 'groq' ? new GroqProvider({ apiKey: config.groqApiKey!, model: config.groqModel })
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
