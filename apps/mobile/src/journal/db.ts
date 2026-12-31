import * as Crypto from 'expo-crypto';
import * as SecureStore from 'expo-secure-store';
import { defaultDatabaseDirectory, deleteDatabaseAsync, openDatabaseAsync } from 'expo-sqlite';
import { File } from 'expo-file-system';
import { z } from 'zod';
import type { Db } from './store';

/** A database file, and the name its key has in the Keystore. */
interface DbFile {
  name: string;
  keyName: string;
}
const JOURNAL: DbFile = { name: 'journal.db', keyName: 'journal-key' };
/** Cards other people share. A file of its own, so a background update never shares the journal's connection. */
const RECEIVED: DbFile = { name: 'received.db', keyName: 'received-key' };
const Key = z.string().regex(/^[0-9a-f]{64}$/);

/** The database is there but Android no longer has its key, so nobody can read it. */
export class KeyLostError extends Error {
  override name = 'KeyLostError';
}

const fileOf = ({ name }: DbFile) => new File(`file://${z.string().parse(defaultDatabaseDirectory)}/${name}`);

async function databaseKey(db: DbFile): Promise<string> {
  const stored = Key.safeParse(await SecureStore.getItemAsync(db.keyName));
  if (stored.success) return stored.data;
  // A new key would only hide what's there. The user decides whether to start over.
  if (fileOf(db).exists) throw new KeyLostError();
  const key = [...Crypto.getRandomBytes(32)].map((b) => b.toString(16).padStart(2, '0')).join('');
  await SecureStore.setItemAsync(db.keyName, key);
  return key;
}

/** Opens one of Kinship's own databases, encrypted with a random key that Android's Keystore protects. */
async function openEncrypted(file: DbFile): Promise<Db> {
  const key = await databaseKey(file);
  const db = await openDatabaseAsync(file.name);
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
    all: (sql, params = []) => db.getAllAsync(sql, params),
  };
}

export const openJournalDb = (): Promise<Db> => openEncrypted(JOURNAL);
export const openReceivedDb = (): Promise<Db> => openEncrypted(RECEIVED);

/** Only for a database whose key is lost, and only when the user asks. */
export async function discardJournalDb(): Promise<void> {
  await deleteDatabaseAsync(JOURNAL.name);
  await SecureStore.deleteItemAsync(JOURNAL.keyName);
}
