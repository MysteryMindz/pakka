// What still stands between this server and real patient data (docs/api-contract-auth.md A0).
// PAKKA_DATA_MODE=real is refused while this list is not empty.
import { consentTexts } from '../domain/consent';
import { languageCodes } from '../domain/languages';
import { AuthStore, defaultDatabasePath } from './auth-store';
import { ContentStore } from './content-store';
import { dataKey } from './data-crypto';
import { retentionDays } from './erasure';

/** Work in the code itself that real data still needs. Remove an entry only when it is done. */
const CODE_BLOCKERS: string[] = [];

let cache: { at: number; key: string; problems: string[] } | null = null;

export function realModeProblems(env: Record<string, string | undefined> = process.env, now = Date.now()): string[] {
  const cacheKey = [env.PAKKA_DATA_KEY, env.PAKKA_RETENTION_DAYS, env.PAKKA_COOKIE_SECURE, env.PAKKA_DB_PATH].join('|');
  if (cache && cache.key === cacheKey && now - cache.at < 60_000) return cache.problems;
  const problems: string[] = [...CODE_BLOCKERS];
  try {
    if (!dataKey(env)) problems.push('PAKKA_DATA_KEY is not set (patient data would not be encrypted).');
  } catch (error) {
    problems.push(error instanceof Error ? error.message : 'PAKKA_DATA_KEY is invalid.');
  }
  try {
    if (retentionDays(env) === null) problems.push('PAKKA_RETENTION_DAYS is not set (the hospital records policy must decide it).');
  } catch (error) {
    problems.push(error instanceof Error ? error.message : 'PAKKA_RETENTION_DAYS is invalid.');
  }
  if (env.PAKKA_COOKIE_SECURE?.trim() !== '1') problems.push('PAKKA_COOKIE_SECURE=1 is not set (the server must be behind HTTPS, with secure cookies only).');
  for (const code of languageCodes) {
    if (consentTexts[code].status !== 'approved') problems.push(`The ${code} consent text is not approved by the hospital.`);
  }
  try {
    const store = new AuthStore(env.PAKKA_DB_PATH?.trim() || defaultDatabasePath());
    try { if (store.countActiveAdmins() === 0) problems.push('No active admin account exists (create one with npm run create-user).'); }
    finally { store.close(); }
  } catch {
    problems.push('The database could not be opened to check for an admin account.');
  }
  try {
    const content = new ContentStore(env.PAKKA_DB_PATH?.trim() || defaultDatabasePath());
    try {
      if (!content.hospitalContentComplete()) {
        problems.push("The hospital information, departments, rooms, Ask answers or scheme list are still the fictional demo content; publish the hospital's own in Admin → Hospital content.");
      }
      for (const kind of content.selfApprovedKinds()) {
        problems.push(`The published ${kind} content was approved by the admin who wrote it; a second admin must review and publish it.`);
      }
    } finally { content.close(); }
  } catch {
    problems.push('The database could not be opened to check the hospital content.');
  }
  cache = { at: now, key: cacheKey, problems };
  return problems;
}
