import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync } from 'expo-sqlite';
import { File } from 'expo-file-system';
import { z } from 'zod';
import type { Db } from './store';

const NAME = 'journal.db';
const KEY_NAME = 'journal-key';
const Key = z.string().regex(/^[0-9a-f]{64}$/);

/** The database is there but Android no longer has its key, so nobody can read it. */
export class KeyLostError extends Error {
  override name = 'KeyLostError';
}

const databaseFile = () => new File(`file://${z.string().parse(defaultDatabaseDirectory)}/${NAME}`);

async function databaseKey(): Promise<string> {
  const stored = Key.safeParse(await SecureStore.getItemAsync(KEY_NAME));
  if (stored.success) return stored.data;
  // A new key would only hide what's there. The user decides whether to start over.
  if (databaseFile().exists) throw new KeyLostError();
  const key = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(KEY_NAME, key);
  return key;
}

/** Opens Kinship's own database, encrypted with a random key that Android's Keystore protects. */
export async function openJournalDb(): Promise<Db> {
  const key = await databaseKey();
  const db = await openDatabaseAsync(NAME);
  try {
    // Without SQLCipher, "PRAGMA key" does nothing and everything would be saved unencrypted.
    if (!(await db.getFirstAsync('PRAGMA cipher_version'))) throw new Error('SQLCipher is missing from this build');
    await db.execAsync(`PRAGMA key = "x'${key}'"`);
    await db.getFirstAsync('SELECT count(*) FROM sqlite_master'); // fails if the key is wrong
  } catch (err) {
    await db.closeAsync();
    throw err;
  }
  return {
    exec: (sql) => db.execAsync(sql),
    run: async (sql, params) => void (await db.runAsync(sql, params)),
    all: (sql) => db.getAllAsync(sql),
  };
}

/** Only for a database whose key is lost, and only when the user asks. */
export async function discardJournalDb(): Promise<void> {
  await deleteDatabaseAsync(NAME);
  await SecureStore.deleteItemAsync(KEY_NAME);
}
