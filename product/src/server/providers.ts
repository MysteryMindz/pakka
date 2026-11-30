// Process-wide provider instances, built from environment keys. With no keys every getter returns
// null and Pakka runs on rules and browser speech.
import { ClaudeProvider } from './adapters/ai/claude';
import { FallbackAiProvider } from './adapters/ai/fallback';
import { GroqProvider } from './adapters/ai/groq';
import { SarvamProvider } from './adapters/ai/sarvam';
import type { AiProvider } from './adapters/ai/types';
import { SarvamSpeech, type SpeechProvider } from './adapters/speech/sarvam';
import { BridgeService } from './bridge-service';
import { aiProviderNames, providerConfig } from './config';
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
    // Every configured provider, in order; a failed or rate-limited call moves on to the next one.
    const providers: AiProvider[] = aiProviderNames(config).map(name => name === 'claude'
      ? new ClaudeProvider({ apiKey: config.anthropicApiKey!, model: config.aiModel })
      : name === 'sarvam' ? new SarvamProvider({ apiKey: config.sarvamApiKey!, model: config.sarvamModel })
      : new GroqProvider({ apiKey: config.groqApiKey!, model: config.groqModel }));
    globalProviders.pakkaAi = providers.length === 0 ? null : providers.length === 1 ? providers[0] : new FallbackAiProvider(providers);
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

/** The speech provider, unless it is resting (no credits, rejected key, rate limit): then null, and browsers speak and listen themselves. */
export function activeSpeechProvider(): SpeechProvider | null {
  const speech = speechProvider();
  return speech && !speech.isResting?.() ? speech : null;
}

export function registrationTurns(): RegistrationTurns {
  if (!globalProviders.pakkaTurns) globalProviders.pakkaTurns = new RegistrationTurns(registrationService(), aiProvider());
  return globalProviders.pakkaTurns;
}
