import { realModeProblems } from './real-mode';

// Optional providers. With no keys Pakka runs fully on rules and browser speech (demo mode).
// Keys come only from the environment (product/.env.local), never from git.

export interface ProviderConfig {
  anthropicApiKey: string | null;
  /** Groq, the other optional AI provider; used when there is no Anthropic key. */
  groqApiKey: string | null;
  sarvamApiKey: string | null;
  aiModel: string;
  groqModel: string;
}

/** Which AI provider runs: Claude when its key is set, else Groq when its key is set, else none (rules only). */
export function aiProviderName(config: ProviderConfig): 'claude' | 'groq' | null {
  if (config.anthropicApiKey) return 'claude';
  return config.groqApiKey ? 'groq' : null;
}

export type DataMode = 'synthetic' | 'real';

/** PAKKA_DATA_MODE (docs/api-contract-auth.md A0). Real mode is refused while anything it needs is missing. */
export function dataMode(env: Record<string, string | undefined> = process.env): DataMode {
  const mode = env.PAKKA_DATA_MODE?.trim() || 'synthetic';
  if (mode === 'synthetic') return 'synthetic';
  if (mode === 'real') {
    const problems = realModeProblems(env);
    if (problems.length) throw new Error(`PAKKA_DATA_MODE=real is refused until these are resolved:\n- ${problems.join('\n- ')}`);
    return 'real';
  }
  throw new Error(`Unknown PAKKA_DATA_MODE "${mode}"; use synthetic or real.`);
}


function key(value: string | undefined): string | null {
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

export function providerConfig(env: Record<string, string | undefined> = process.env): ProviderConfig {
  return {
    anthropicApiKey: key(env.ANTHROPIC_API_KEY),
    groqApiKey: key(env.GROQ_API_KEY),
    sarvamApiKey: key(env.SARVAM_API_KEY),
    aiModel: key(env.PAKKA_AI_MODEL) ?? 'claude-sonnet-5-5',
    groqModel: key(env.PAKKA_GROQ_MODEL) ?? 'openai/gpt-oss-120b',
  };
}

export interface PublicConfig {
  demoMode: boolean;
  dataMode: DataMode;
  /** Always true: logins can no longer be switched off. Kept for clients that read it. */
  authEnforced: true;
  providers: { ai: 'claude' | 'groq' | 'rules'; stt: 'sarvam' | 'browser'; tts: 'sarvam' | 'browser' };
}

/** What the browser may know: which providers are on, never the keys. */
export function publicConfig(config: ProviderConfig = providerConfig(), env: Record<string, string | undefined> = process.env): PublicConfig {
  return {
    demoMode: aiProviderName(config) === null,
    dataMode: dataMode(env),
    authEnforced: true,
    providers: {
      ai: aiProviderName(config) ?? 'rules',
      stt: config.sarvamApiKey ? 'sarvam' : 'browser',
      tts: config.sarvamApiKey ? 'sarvam' : 'browser',
    },
  };
}
