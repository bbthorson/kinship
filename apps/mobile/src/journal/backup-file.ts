import { openBackup, sealBackup } from '@kinship/core';
import * as Crypto from 'expo-crypto';
import { Directory, File, Paths } from 'expo-file-system';
import { shareAsync } from 'expo-sharing';
import { z } from 'zod';
import { BackupContentSchema, type JournalData } from './store';

const MIME = 'application/octet-stream';

const fileName = (now: Date): string => {
  const two = (n: number) => String(n).padStart(2, '0');
  return `kinship-${now.getFullYear()}-${two(now.getMonth() + 1)}-${two(now.getDate())}.kinship`;
};

const seal = (data: JournalData, code: string): string => sealBackup(JSON.stringify({ people: data.people, events: data.events }), code, Crypto.getRandomBytes);

/** Hands the file to Drive, email or another app. Android doesn't say whether that app kept it. */
export async function shareBackup(data: JournalData, code: string): Promise<void> {
  const file = new File(Paths.cache, fileName(new Date()));
  file.create({ overwrite: true });
  await file.write(seal(data, code));
  await shareAsync(file.uri, { mimeType: MIME, dialogTitle: 'Save the backup file' });
}

const Coded = z.object({ code: z.string() });

/** The folder picker throws when it's closed without a choice, unlike the file picker. */
async function pickFolder(): Promise<Directory | undefined> {
  try {
    return await Directory.pickDirectoryAsync();
  } catch (err) {
    if (Coded.safeParse(err).data?.code === 'ERR_PICKER_CANCELLED') return undefined;
    throw err;
  }
}

/** Saves into a folder the user picks. False if they pick none. */
export async function saveBackup(data: JournalData, code: string): Promise<boolean> {
  const folder = await pickFolder();
  if (!folder) return false;
  const sealed = seal(data, code);
  const file = folder.createFile(fileName(new Date()), MIME);
  await file.write(sealed);
  if ((await file.text()) !== sealed) throw new Error('backup file did not read back');
  return true;
}

export type ReadBackupResult = { ok: true; data: JournalData } | { ok: false; reason: 'cancelled' | 'not_a_backup' | 'wrong_code' };

export async function readBackup(code: string): Promise<ReadBackupResult> {
  const choice = await File.pickFileAsync();
  if (choice.canceled) return { ok: false, reason: 'cancelled' };
  const opened = openBackup(await choice.result.text(), code);
  if (!opened.ok) return opened;
  try {
    return { ok: true, data: BackupContentSchema.parse(JSON.parse(opened.plaintext)) };
  } catch {
    return { ok: false, reason: 'not_a_backup' };
  }
}
