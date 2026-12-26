/** Keeps the first of each set of matching items, in order. */
export function uniqueBy<T>(items: readonly T[], same: (a: T, b: T) => boolean): T[] {
  const kept: T[] = [];
  for (const item of items) if (!kept.some((k) => same(k, item))) kept.push(item);
  return kept;
}

export const emailKey = (address: string): string => address.toLowerCase();

/**
 * The same number however it is punctuated. A full number without its country
 * code matches the one that has it. Two different country codes never match,
 * and neither do numbers with different extensions.
 */
export function samePhone(a: string, b: string): boolean {
  const x = dialled(a);
  const y = dialled(b);
  if (x === y) return true;
  if (x.startsWith('+') === y.startsWith('+')) return false;
  const [full, local] = x.startsWith('+') ? [x, y] : [y, x];
  return local.length >= 10 && full.length - local.length <= 4 && full.endsWith(local);
}

const dialled = (n: string): string => n.replace(/[^\d+*#,;]/g, '');
