import { demoAngioplastyRule } from './claims';
import { parseClaimRule, type ClaimRule } from './claim-rules';
import cataract from '../../seed/rules/cataract-demo.json';
import delivery from '../../seed/rules/delivery-demo.json';

/**
 * Every claim package Pakka can prepare. Each is validated by parseClaimRule, marked illustrative and labelled as not
 * an official PM-JAY rule. A case gets a package only by an explicit choice (desk or admin) or demo seed data, never by
 * inference from dictation.
 */
export const claimPackages: readonly ClaimRule[] = [demoAngioplastyRule, parseClaimRule(cataract), parseClaimRule(delivery)];

export function claimPackage(id: string | null | undefined): ClaimRule | null {
  return claimPackages.find(rule => rule.id === id) ?? null;
}

/** Shown wherever a package is named, so no screen implies an official rule. */
export const ILLUSTRATIVE_NOTE = 'Illustrative synthetic checklist, not an official PM-JAY rule.';
