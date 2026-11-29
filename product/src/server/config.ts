// Optional providers. With no keys Pakka runs fully on rules and browser speech (demo mode).
// Keys come only from the environment (product/.env.local), never from git.

export interface ProviderConfig {
  anthropicApiKey: string | null;
  sarvamApiKey: string | null;
  aiModel: string;
}

export type DataMode = 'synthetic' | 'real';

/** PAKKA_DATA_MODE (docs/api-contract-auth.md A0). Real mode cannot start until every protection exists. */
export function dataMode(env: Record<string, string | undefined> = process.env): DataMode {
  const mode = env.PAKKA_DATA_MODE?.trim() || 'synthetic';
  if (mode === 'synthetic') return 'synthetic';
  if (mode === 'real') {
    throw new Error('PAKKA_DATA_MODE=real is refused: encryption at rest, retention, consent approval and patient-link access (A6, A7, A10) are not all in place yet.');
  }
  throw new Error(`Unknown PAKKA_DATA_MODE "${mode}"; use synthetic or real.`);
}

/**
 * Logins are enforced by default. PAKKA_AUTH_ENFORCE=off is a temporary escape hatch for the move to
 * logins (synthetic mode only), so screens and journeys keep working until they sign in.
 */
export function authEnforced(env: Record<string, string | undefined> = process.env): boolean {
  if (env.PAKKA_AUTH_ENFORCE?.trim() === 'off') {
    if (dataMode(env) !== 'synthetic') throw new Error('PAKKA_AUTH_ENFORCE=off is only allowed in synthetic mode.');
    return false;
  }
  return true;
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
  dataMode: DataMode;
  authEnforced: boolean;
  providers: { ai: 'claude' | 'rules'; stt: 'sarvam' | 'browser'; tts: 'sarvam' | 'browser' };
}

/** What the browser may know: which providers are on, never the keys. */
export function publicConfig(config: ProviderConfig = providerConfig(), env: Record<string, string | undefined> = process.env): PublicConfig {
  return {
    demoMode: config.anthropicApiKey === null,
    dataMode: dataMode(env),
    authEnforced: authEnforced(env),
    providers: {
      ai: config.anthropicApiKey ? 'claude' : 'rules',
      stt: config.sarvamApiKey ? 'sarvam' : 'browser',
      tts: config.sarvamApiKey ? 'sarvam' : 'browser',
    },
  };
}
