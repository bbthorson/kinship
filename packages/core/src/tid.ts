const ALPHABET = '234567abcdefghijklmnopqrstuvwxyz';

export const TID = /^[234567abcdefghij][234567abcdefghijklmnopqrstuvwxyz]{12}$/;

/**
 * Makes atproto TIDs: 13 characters that sort in the order they were made.
 * `after` is the newest TID already stored, so new ones stay in order even if
 * the phone's clock is set back.
 */
export function createTidClock(clockId: number, after?: string): (now: number) => string {
  let last = after && TID.test(after) ? decode(after) >> 10n : 0n;
  return (now) => {
    const micros = BigInt(Math.trunc(now)) * 1000n;
    last = micros > last ? micros : last + 1n;
    return encode((last << 10n) | BigInt(clockId & 1023));
  };
}

function encode(value: bigint): string {
  let out = '';
  for (let v = value, i = 0; i < 13; i++, v >>= 5n) out = ALPHABET.charAt(Number(v & 31n)) + out;
  return out;
}

const decode = (tid: string): bigint => [...tid].reduce((n, c) => (n << 5n) | BigInt(ALPHABET.indexOf(c)), 0n);
