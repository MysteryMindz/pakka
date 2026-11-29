// Visit ids. Synthetic mode: SYN-OPD-<uuid> / SYN-IPD-…; real mode: OPD-<uuid> / IPD-…
// The two never mix: real mode refuses every SYN- id, and synthetic mode accepts only SYN- ids.
import { randomUUID } from 'node:crypto';
import type { DataMode } from './config';

const SHAPE = /^[A-Za-z0-9-]{5,100}$/;

export function newOpdVisitId(mode: DataMode): string {
  return `${mode === 'synthetic' ? 'SYN-' : ''}OPD-${randomUUID()}`;
}

/** True when the id belongs to the current data mode. */
export function isVisitIdForMode(id: string, mode: DataMode): boolean {
  if (!SHAPE.test(id)) return false;
  return mode === 'synthetic' ? id.startsWith('SYN-') : !id.startsWith('SYN-') && /^(OPD|IPD)-/.test(id);
}

export function isOpdVisitId(id: string): boolean {
  return SHAPE.test(id) && /^(SYN-)?OPD-/.test(id);
}
