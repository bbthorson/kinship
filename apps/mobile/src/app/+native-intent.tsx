/** The sign-in page returns through a link that `accounts/oauth.ts` is waiting for. It isn't a screen. */
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  if (!path.includes('auth/callback')) return path;
  return initial ? '/accounts' : null;
}
