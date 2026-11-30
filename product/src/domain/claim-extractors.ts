import { extractImplantSize, type ImplantSizeProposal } from './implant-extract';

/** Named, reviewed adapters only. Rule JSON may select one of these names; it can never contain executable code. */
export type ClaimValueAdapterId = 'implant_size_v1';
export interface ClaimValueProposal { value: string; source: string; }

interface ClaimValueAdapter {
  extract(text: string): ClaimValueProposal | null;
  canonicalize(value: string): string | null;
}

/** Both dimensions and the unit must be explicit. */
export function canonicalImplantSize(value: string): string | null {
  const match = /^(\d(?:\.\d+)?)\s*(?:×|x|by)\s*(\d{1,2}(?:\.\d+)?)\s*mm$/i.exec(value.trim());
  return match ? `${match[1]} × ${match[2]} mm` : null;
}

const adapters: Record<ClaimValueAdapterId, ClaimValueAdapter> = {
  implant_size_v1: {
    extract: (text: string): ImplantSizeProposal | null => extractImplantSize(text),
    canonicalize: canonicalImplantSize,
  },
};

export function isClaimValueAdapterId(value: unknown): value is ClaimValueAdapterId {
  return typeof value === 'string' && Object.hasOwn(adapters, value);
}

export function extractClaimValue(id: ClaimValueAdapterId, text: string): ClaimValueProposal | null {
  return adapters[id].extract(text);
}

export function canonicalClaimValue(id: ClaimValueAdapterId, value: string): string | null {
  return adapters[id].canonicalize(value);
}
