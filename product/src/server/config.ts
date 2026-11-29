// Optional providers. With no keys Pakka runs fully on rules and browser speech (demo mode).
// Keys come only from the environment (product/.env.local), never from git.

export interface ProviderConfig {
  anthropicApiKey: string | null;
  sarvamApiKey: string | null;
  aiModel: string;
}

function key(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function providerConfig(env: Record<string, string | undefined> = process.env): ProviderConfig {
  return {
    anthropicApiKey: key(env.ANTHROPIC_API_KEY),
    sarvamApiKey: key(env.SARVAM_API_KEY),
    aiModel: key(env.PAKKA_AI_MODEL) ?? 'claude-sonnet-5-5',
  };
}

export interface PublicConfig {
  demoMode: boolean;
  providers: { ai: 'claude' | 'rules'; stt: 'sarvam' | 'browser'; tts: 'sarvam' | 'browser' };
}

/** What the browser may know: which providers are on, never the keys. */
export function publicConfig(config: ProviderConfig = providerConfig()): PublicConfig {
  return {
    demoMode: config.anthropicApiKey === null,
    providers: {
      ai: config.anthropicApiKey ? 'claude' : 'rules',
      stt: config.sarvamApiKey ? 'sarvam' : 'browser',
      tts: config.sarvamApiKey ? 'sarvam' : 'browser',
    },
  };
}
