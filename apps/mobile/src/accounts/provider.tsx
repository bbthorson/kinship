import { DidSchema, type LinkedAccount, LinkedAccountSchema } from '@kinship/core';
import * as SecureStore from 'expo-secure-store';
import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { lookUp } from './api';
import { type AccountSessionAgent, hasEnded, restore, restoreAgent, signIn, signOut } from './oauth';
import type { Asker } from './sources';

const ME = 'account';

type Account = { status: 'loading' } | { status: 'signed-out' } | ({ status: 'signed-in' } & LinkedAccount);

interface AccountValue {
  account: Account;
  /** False if the user closed the sign-in page. */
  signIn: (handle: string) => Promise<boolean>;
  signOut: () => Promise<void>;
  /** Runs something as the signed-in account. Signs out if the sign-in has ended. */
  as: <T>(work: (me: Asker) => Promise<T>) => Promise<T>;
  /** Runs Spaces or broker XRPC work as the signed-in AccountAgent. */
  asAgent: <T>(work: (agent: AccountSessionAgent) => Promise<T>) => Promise<T>;
  /** Registers cleanup that runs while the OAuth session is still valid on sign-out. Returns unsubscribe. */
  registerBeforeSignOut: (listener: (did: string) => Promise<void>) => () => void;
}

const AccountContext = createContext<AccountValue | null>(null);

export function useAccount(): AccountValue {
  const value = useContext(AccountContext);
  if (!value) throw new Error('useAccount needs an AccountProvider');
  return value;
}

async function remembered(): Promise<Account> {
  try {
    const saved = LinkedAccountSchema.safeParse(JSON.parse((await SecureStore.getItemAsync(ME)) ?? 'null'));
    return saved.success ? { status: 'signed-in', ...saved.data } : { status: 'signed-out' };
  } catch {
    return { status: 'signed-out' };
  }
}

/** The user's own AT Protocol account. Optional: nothing else in the app waits for it. */
export function AccountProvider({ children }: { children: ReactNode }) {
  const [account, setAccount] = useState<Account>({ status: 'loading' });
  const beforeSignOutListeners = useRef(new Set<(did: string) => Promise<void>>());
  useEffect(() => void remembered().then(setAccount), []);

  const registerBeforeSignOut = useCallback((listener: (did: string) => Promise<void>) => {
    beforeSignOutListeners.current.add(listener);
    return () => {
      beforeSignOutListeners.current.delete(listener);
    };
  }, []);

  const forget = useCallback(async () => {
    await SecureStore.deleteItemAsync(ME);
    setAccount({ status: 'signed-out' });
  }, []);

  const value = useMemo(
    (): AccountValue => ({
      account,
      registerBeforeSignOut,
      signIn: async (handle) => {
        const me = await signIn(handle);
        if (!me) return false;
        // Signing in worked even if the profile can't be read just now.
        const profile = await lookUp(me.did).catch(() => undefined);
        const linked: LinkedAccount = { did: DidSchema.parse(me.did), handle: profile?.handle ?? handle };
        await SecureStore.setItemAsync(ME, JSON.stringify(linked));
        setAccount({ status: 'signed-in', ...linked });
        return true;
      },
      signOut: async () => {
        if (account.status !== 'signed-in') return;
        for (const listener of beforeSignOutListeners.current) {
          await listener(account.did).catch(() => console.warn('beforeSignOut hook failed'));
        }
        await signOut(account.did).catch(() => console.warn('could not tell the server about signing out'));
        await forget();
      },
      as: async (work) => {
        if (account.status !== 'signed-in') throw new Error('not signed in');
        try {
          return await work(await restore(account.did));
        } catch (err) {
          if (hasEnded(err)) await forget();
          throw err;
        }
      },
      asAgent: async (work) => {
        if (account.status !== 'signed-in') throw new Error('not signed in');
        try {
          return await work(await restoreAgent(account.did));
        } catch (err) {
          if (hasEnded(err)) await forget();
          throw err;
        }
      },
    }),
    [account, forget, registerBeforeSignOut],
  );
  return <AccountContext.Provider value={value}>{children}</AccountContext.Provider>;
}
