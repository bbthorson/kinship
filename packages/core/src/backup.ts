import { xchacha20poly1305 } from '@noble/ciphers/chacha.js';
import { hkdf } from '@noble/hashes/hkdf.js';
import { sha256 } from '@noble/hashes/sha2.js';
import { z } from 'zod';
import { fromBase64Url, toBase64Url } from './sealed-vcf';

/**
 * Backup files (decision 0005): XChaCha20-Poly1305 under a key derived from a
 * generated recovery code. The code has 120 random bits, so guessing it from
 * the file is hopeless and it needs no slow password hashing.
 */
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ'; // Crockford: no I, L, O or U
const CODE_LENGTH = 24;
const NONCE_BYTES = 24;

type RandomBytes = (length: number) => Uint8Array;

export function createRecoveryCode(random: RandomBytes): string {
  // 256 is a multiple of 32, so the remainder is unbiased.
  const code = [...random(CODE_LENGTH)].map((b) => ALPHABET.charAt(b % 32)).join('');
  return code.match(/.{4}/g)?.join('-') ?? code;
}

/** Accepts lower case, any spacing, and the letters people mix up. Null if it can't be a code. */
export function normalizeRecoveryCode(typed: string): string | null {
  const code = typed.toUpperCase().replace(/[\s-]/g, '').replace(/O/g, '0').replace(/[IL]/g, '1');
  return code.length === CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

export const BackupFileSchema = z.object({
  type: z.literal('kinship-backup'),
  version: z.literal(1),
  nonce: z.string(),
  ciphertext: z.string(),
});

const utf8 = (s: string) => new TextEncoder().encode(s);
const HEADER = utf8('kinship-backup v1');

function cipher(code: string, nonce: Uint8Array) {
  const normalized = normalizeRecoveryCode(code);
  if (!normalized) throw new Error('not a recovery code');
  return xchacha20poly1305(hkdf(sha256, utf8(normalized), undefined, HEADER, 32), nonce, HEADER);
}

export function sealBackup(plaintext: string, code: string, random: RandomBytes): string {
  const nonce = random(NONCE_BYTES);
  const ciphertext = cipher(code, nonce).encrypt(utf8(plaintext));
  return JSON.stringify({ type: 'kinship-backup', version: 1, nonce: toBase64Url(nonce), ciphertext: toBase64Url(ciphertext) } satisfies z.infer<typeof BackupFileSchema>);
}

export type OpenBackupResult = { ok: true; plaintext: string } | { ok: false; reason: 'not_a_backup' | 'wrong_code' };

export function openBackup(file: string, code: string): OpenBackupResult {
  let parsed: z.infer<typeof BackupFileSchema>;
  let nonce: Uint8Array;
  let ciphertext: Uint8Array;
  try {
    parsed = BackupFileSchema.parse(JSON.parse(file));
    nonce = fromBase64Url(parsed.nonce);
    ciphertext = fromBase64Url(parsed.ciphertext);
    if (nonce.length !== NONCE_BYTES) throw new Error('bad nonce');
  } catch {
    return { ok: false, reason: 'not_a_backup' };
  }
  try {
    return { ok: true, plaintext: new TextDecoder().decode(cipher(code, nonce).decrypt(ciphertext)) };
  } catch {
    // Damage and a wrong code can't be told apart.
    return { ok: false, reason: 'wrong_code' };
  }
}
