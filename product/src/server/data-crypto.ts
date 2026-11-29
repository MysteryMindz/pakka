// Field-level encryption at rest (docs/api-contract-auth.md A10): AES-256-GCM with PAKKA_DATA_KEY.
// Self-contained (node: imports only) so the backup and restore commands can use it directly.
//
// Values are sealed as "enc1:<iv>.<tag>.<ciphertext>" (base64url). Each value is bound to its purpose
// (for example "encounter" or "care_question"), so a ciphertext cannot be moved into another kind of field.
// Rows written before encryption was switched on stay readable as plain text and are sealed when rewritten.
import { createCipheriv, createDecipheriv, randomBytes } from 'node:crypto';

const TEXT_PREFIX = 'enc1:';
const BYTES_MAGIC = Buffer.from('PKE1');

let cached: { raw: string; key: Buffer } | null = null;

/** The 32-byte data key from PAKKA_DATA_KEY (base64), or null when not configured. */
export function dataKey(env: Record<string, string | undefined> = process.env): Buffer | null {
  const raw = env.PAKKA_DATA_KEY?.trim();
  if (!raw) return null;
  if (cached?.raw === raw) return cached.key;
  const key = Buffer.from(raw, 'base64');
  if (key.length !== 32) throw new Error('PAKKA_DATA_KEY must be 32 random bytes, base64-encoded (for example: openssl rand -base64 32).');
  cached = { raw, key };
  return key;
}

function seal(plain: Buffer, purpose: string, key: Buffer): { iv: Buffer; tag: Buffer; data: Buffer } {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', key, iv);
  cipher.setAAD(Buffer.from(purpose));
  const data = Buffer.concat([cipher.update(plain), cipher.final()]);
  return { iv, tag: cipher.getAuthTag(), data };
}

function unseal(iv: Buffer, tag: Buffer, data: Buffer, purpose: string, key: Buffer): Buffer {
  const decipher = createDecipheriv('aes-256-gcm', key, iv);
  decipher.setAAD(Buffer.from(purpose));
  decipher.setAuthTag(tag);
  try {
    return Buffer.concat([decipher.update(data), decipher.final()]);
  } catch {
    throw new Error('Stored data could not be decrypted: wrong PAKKA_DATA_KEY, or the data was altered.');
  }
}

export function isSealedText(value: string): boolean {
  return value.startsWith(TEXT_PREFIX);
}

/** Seals text when a key is configured; otherwise returns it unchanged (synthetic mode without a key). */
export function sealText(plain: string, purpose: string): string {
  const key = dataKey();
  if (!key) return plain;
  const { iv, tag, data } = seal(Buffer.from(plain, 'utf8'), purpose, key);
  return `${TEXT_PREFIX}${iv.toString('base64url')}.${tag.toString('base64url')}.${data.toString('base64url')}`;
}

/** Opens sealed text; plain (legacy) text is returned as it is. */
export function openText(stored: string, purpose: string): string {
  if (!isSealedText(stored)) return stored;
  const key = dataKey();
  if (!key) throw new Error('This data is encrypted; set PAKKA_DATA_KEY to read it.');
  const [iv, tag, data] = stored.slice(TEXT_PREFIX.length).split('.');
  if (!iv || !tag || data === undefined) throw new Error('Stored data is damaged.');
  return unseal(Buffer.from(iv, 'base64url'), Buffer.from(tag, 'base64url'), Buffer.from(data, 'base64url'), purpose, key).toString('utf8');
}

export function sealNullable(plain: string | null, purpose: string): string | null {
  return plain === null ? null : sealText(plain, purpose);
}

export function openNullable(stored: string | null, purpose: string): string | null {
  return stored === null ? null : openText(stored, purpose);
}

/** Seals bytes (uploaded documents, backups) as PKE1 | iv(12) | tag(16) | ciphertext. */
export function sealBytes(plain: Uint8Array, purpose: string, key: Buffer | null = dataKey()): Uint8Array {
  if (!key) return plain;
  const { iv, tag, data } = seal(Buffer.from(plain), purpose, key);
  return new Uint8Array(Buffer.concat([BYTES_MAGIC, iv, tag, data]));
}

export function openBytes(stored: Uint8Array, purpose: string, key: Buffer | null = dataKey()): Uint8Array {
  const buffer = Buffer.from(stored);
  if (buffer.length < 32 || !buffer.subarray(0, 4).equals(BYTES_MAGIC)) return stored;
  if (!key) throw new Error('This data is encrypted; set PAKKA_DATA_KEY to read it.');
  return new Uint8Array(unseal(buffer.subarray(4, 16), buffer.subarray(16, 32), buffer.subarray(32), purpose, key));
}
