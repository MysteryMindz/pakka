// The QR poster at the hospital entrance (B13). Scanning it opens voice registration on the patient's own phone:
// `?device=own` signs the patient in at the end and keeps their ID and password on screen (auth contract A6).

export const REGISTER_PATH = '/h/demo-ggh/register?device=own';

/** Why a phone may not be able to use the address on the poster. */
export type PosterWarning = 'local' | 'not-https';

export type PosterTarget =
  | { ok: true; url: string; warnings: PosterWarning[] }
  | { ok: false; error: string };

const localHosts = new Set(['localhost', '127.0.0.1', '0.0.0.0', '[::1]', '[::]']);

/**
 * The address the QR code encodes, from the address patients' phones reach Pakka at (for example
 * https://opd.example-hospital.in, or a path under it). A scheme is added when missing.
 */
export function posterTarget(publicAddress: string): PosterTarget {
  const trimmed = publicAddress.trim();
  if (!trimmed) return { ok: false, error: 'Enter the address patients’ phones open Pakka at.' };
  const withScheme = /^[a-z][a-z0-9+.-]*:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let base: URL;
  try { base = new URL(withScheme); } catch { return { ok: false, error: 'That is not a web address.' }; }
  if (base.protocol !== 'https:' && base.protocol !== 'http:') return { ok: false, error: 'The address must start with https://.' };
  if (base.username || base.password) return { ok: false, error: 'The address must not contain a username or password.' };
  if (base.search || base.hash) return { ok: false, error: 'Leave out anything after ? or # in the address.' };
  const prefix = base.pathname.replace(/\/+$/, '');
  const url = `${base.origin}${prefix}${REGISTER_PATH}`;
  const warnings: PosterWarning[] = [];
  const host = base.hostname.toLowerCase();
  if (localHosts.has(host) || host.endsWith('.localhost') || host.startsWith('127.')) warnings.push('local');
  if (base.protocol !== 'https:') warnings.push('not-https');
  return { ok: true, url, warnings };
}

/** The address this server was reached at, from the request headers (used when PAKKA_PUBLIC_URL is not set). */
export function addressFromRequest(headers: { get(name: string): string | null }): string {
  const host = headers.get('x-forwarded-host')?.split(',')[0]?.trim() || headers.get('host')?.trim() || 'localhost:3000';
  const forwarded = headers.get('x-forwarded-proto')?.split(',')[0]?.trim().toLowerCase();
  const proto = forwarded === 'https' || forwarded === 'http' ? forwarded : 'http';
  return `${proto}://${host}`;
}
