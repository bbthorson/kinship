import type { ReachedOut } from '../follow-up/follow-up';
import type { JournalSession } from './session';
import type { Prefs } from './store';

/** What the app remembers about itself rather than about a person. */
export const settingActions = (session: JournalSession) => ({
  setAccountHidden: (key: string, hidden: boolean): Promise<void> =>
    session.inTurn(async ({ store, saved }) => {
      const others = saved.hiddenAccounts.filter((k) => k !== key);
      const hiddenAccounts = hidden ? [...others, key] : others;
      await store.setHiddenAccounts(hiddenAccounts);
      session.publish({ ...saved, hiddenAccounts });
    }),
  setPrefs: (patch: Partial<Prefs>): Promise<void> =>
    session.inTurn(async ({ store, saved }) => {
      const prefs = { ...saved.prefs, ...patch };
      await store.setPrefs(prefs);
      session.publish({ ...saved, prefs });
    }),
  setReachedOut: (reachedOut: ReachedOut | undefined): Promise<void> =>
    session.inTurn(async ({ store, saved }) => {
      await store.setReachedOut(reachedOut);
      session.publish({ ...saved, reachedOut });
    }),
  markAccountsSeen: (dids: readonly string[]): Promise<void> =>
    session.inTurn(async ({ store, saved }) => {
      const seenAccounts = [...new Set([...saved.seenAccounts, ...dids])];
      if (seenAccounts.length === saved.seenAccounts.length) return;
      await store.setSeenAccounts(seenAccounts);
      session.publish({ ...saved, seenAccounts });
    }),
  dismissAccount: (did: string): Promise<void> =>
    session.inTurn(async ({ store, saved }) => {
      const dismissedAccounts = [...new Set([...saved.dismissedAccounts, did])];
      await store.setDismissedAccounts(dismissedAccounts);
      session.publish({ ...saved, dismissedAccounts });
    }),
  finishWelcome: (): Promise<void> =>
    session.inTurn(async ({ store, saved }) => {
      await store.setWelcomed();
      session.publish({ ...saved, welcomed: true });
    }),
});
