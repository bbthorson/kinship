import { normalizeRecoveryCode } from '@kinship/core';
import type { ReadBackupResult } from './backup-file';
import type { JournalSession } from './session';
import type { JournalData } from './store';

/** Where backup files go and come from: `backup-file.ts`, or a stand-in for tests. */
export interface BackupFiles {
  share: (data: JournalData, code: string) => Promise<void>;
  /** False if no folder was picked. */
  save: (data: JournalData, code: string) => Promise<boolean>;
  read: (code: string) => Promise<ReadBackupResult>;
}

export type RestoreResult = { ok: true } | Extract<ReadBackupResult, { ok: false }>;

export const backupActions = (session: JournalSession, files: BackupFiles) => ({
  backUp: (to: 'app' | 'folder'): Promise<boolean> =>
    session.inTurn(async ({ store, saved }) => {
      if (to === 'app') await files.share(saved, saved.recoveryCode);
      else if (!(await files.save(saved, saved.recoveryCode))) return false;
      const now = Date.now();
      await store.setLastBackupAt(now);
      session.publish({ ...saved, lastBackupAt: now });
      return true;
    }),
  restore: (typed: string): Promise<RestoreResult> =>
    session.inTurn(async (live): Promise<RestoreResult> => {
      const backup = await files.read(typed);
      if (!backup.ok) return backup;
      await live.store.merge(backup.data);
      // A new phone keeps using the code already written down.
      const code = normalizeRecoveryCode(typed)?.match(/.{4}/g)?.join('-');
      if (code && live.saved.lastBackupAt === undefined) await live.store.setRecoveryCode(code);
      await session.reload(live);
      return { ok: true };
    }),
});
