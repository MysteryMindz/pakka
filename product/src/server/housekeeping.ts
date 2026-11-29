// Hourly housekeeping (A10): abandoned registration drafts, expired sessions and login records, and
// visits past PAKKA_RETENTION_DAYS. Started once per server process from src/instrumentation.ts.
import type { AuthStore } from './auth-store';
import { Erasure, retentionDays } from './erasure';

export interface HousekeepingReport { draftsRemoved: number; visitsErased: string[]; }

export function runHousekeeping(erasure: Erasure, auth: AuthStore, now = new Date()): HousekeepingReport {
  const draftsRemoved = erasure.purgeAbandonedDrafts(now.getTime());
  auth.purgeExpired(now.getTime());
  const days = retentionDays();
  const visitsErased: string[] = [];
  if (days !== null) {
    for (const visitId of erasure.expiredVisits(days, now)) {
      const result = erasure.eraseVisit(visitId, 'retention policy', `Older than the ${days}-day retention period`);
      if (result.erased) {
        visitsErased.push(visitId);
        auth.audit({ user: null, visitId, action: 'visit.erased_by_retention', result: 'allowed' });
      }
    }
  }
  return { draftsRemoved, visitsErased };
}

const HOUR = 60 * 60 * 1000;
const globalTimer = globalThis as typeof globalThis & { pakkaHousekeeping?: NodeJS.Timeout };

export async function startHousekeeping(): Promise<void> {
  if (globalTimer.pakkaHousekeeping) return;
  const { authStore } = await import('./auth');
  const erasure = new Erasure();
  const tick = () => {
    try {
      const report = runHousekeeping(erasure, authStore());
      if (report.visitsErased.length || report.draftsRemoved) {
        // Counts only: never patient data in logs.
        console.info(`Housekeeping: ${report.visitsErased.length} visit(s) past retention erased, ${report.draftsRemoved} abandoned draft(s) removed.`);
      }
    } catch (error) {
      console.error(`Housekeeping failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
  };
  setTimeout(tick, 60_000).unref();
  globalTimer.pakkaHousekeeping = setInterval(tick, HOUR);
  globalTimer.pakkaHousekeeping.unref();
}
