// Checked once when the server starts (src/instrumentation.ts): a bad key, retention value or a refused
// real mode stops the server with a clear message instead of failing later on a patient's request.
import { dataMode } from './config';
import { dataKey } from './data-crypto';
import { retentionDays } from './erasure';

export function checkStartup(env: Record<string, string | undefined> = process.env): void {
  const mode = dataMode(env);
  const encrypted = dataKey(env) !== null;
  const days = retentionDays(env);
  // Settings only; never secrets or patient data.
  console.info(`Pakka: ${mode} data mode; patient data ${encrypted ? 'encrypted at rest' : 'NOT encrypted (no PAKKA_DATA_KEY)'}; retention ${days === null ? 'not set' : `${days} days`}.`);
}
