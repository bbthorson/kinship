import { randomBytes } from 'node:crypto';
import { describe, expect, it } from 'vitest';
import { createRecoveryCode, normalizeRecoveryCode, openBackup, sealBackup } from './backup';

const random = (n: number) => new Uint8Array(randomBytes(n));
const code = createRecoveryCode(random);

describe('backup', () => {
  it('opens with the code however it is typed', () => {
    const file = sealBackup('{"name":"José"}', code, random);
    expect(file).not.toContain('José');
    for (const typed of [code, code.toLowerCase(), code.replace(/-/g, ' '), ` ${code.replace(/-/g, '')} `]) {
      expect(openBackup(file, typed)).toEqual({ ok: true, plaintext: '{"name":"José"}' });
    }
  });

  it('reads the letters people mix up', () => expect(normalizeRecoveryCode('oil0-0000-0000-0000-0000-0000')).toBe('011000000000000000000000'));

  it('refuses a wrong code, a damaged file and other files', () => {
    const file = sealBackup('secret', code, random);
    const damaged = file.replace(/"ciphertext":"(.)/, (_, c: string) => `"ciphertext":"${c === 'A' ? 'B' : 'A'}`);
    expect(openBackup(file, createRecoveryCode(random))).toEqual({ ok: false, reason: 'wrong_code' });
    expect(openBackup(file, 'short')).toEqual({ ok: false, reason: 'wrong_code' });
    expect(openBackup(damaged, code)).toEqual({ ok: false, reason: 'wrong_code' });
    for (const other of ['', '{}', 'not json', '{"type":"kinship-backup","version":2}']) expect(openBackup(other, code)).toEqual({ ok: false, reason: 'not_a_backup' });
  });

  it('seals the same data differently every time', () => expect(sealBackup('x', code, random)).not.toBe(sealBackup('x', code, random)));
});
