import { openReceivedDb } from '../journal/db';
import { ReceivedCards } from './received-cards';
import type { PulledChanges } from './sync-engine';

let opening: Promise<ReceivedCards> | undefined;

/** One connection for the app and its background task. A failed open is tried again next time. */
export function receivedCards(): Promise<ReceivedCards> {
  opening ??= openReceivedDb()
    .then((db) => ReceivedCards.open(db))
    .catch((err: unknown) => {
      opening = undefined;
      throw err;
    });
  return opening;
}

export const saveReceived = (did: string) => async (changes: PulledChanges): Promise<void> => (await receivedCards()).save(did, changes, Date.now());
