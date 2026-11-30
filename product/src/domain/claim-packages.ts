import { demoAngioplastyRule } from './claims';
import type { ClaimRule } from './claim-rules';

/**
 * Every claim package Pakka can prepare. Each is validated by parseClaimRule, marked illustrative and labelled as not
 * an official PM-JAY rule. A case gets a package only by an explicit choice (desk or admin) or demo seed data, never by
 * inference from dictation.
 */
export const claimPackages: readonly ClaimRule[] = [demoAngioplastyRule];

export function claimPackage(id: string | null | undefined): ClaimRule | null {
  return claimPackages.find(rule => rule.id === id) ?? null;
}

/** Shown wherever a package is named, so no screen implies an official rule. */
export const ILLUSTRATIVE_NOTE = 'Illustrative synthetic checklist, not an official PM-JAY rule.';
