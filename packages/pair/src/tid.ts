const S32 = '234567abcdefghijklmnopqrstuvwxyz';

let last = 0n;

/**
 * An atproto TID: 53 bits of microseconds and a 10-bit clock id, as 13
 * sortable base32 chars. Strictly increasing within one process.
 */
export function newTid(nowMs: number = Date.now(), clockId: number = Math.floor(Math.random() * 1024)): string {
  let n = (BigInt(Math.floor(nowMs * 1000)) << 10n) | BigInt(clockId & 1023);
  if (n <= last) n = last + 1n;
  last = n;
  let out = '';
  for (let i = 0; i < 13; i++) {
    out = S32.charAt(Number(n & 31n)) + out;
    n >>= 5n;
  }
  return out;
}

export const TID_PATTERN = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/;
