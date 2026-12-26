import { DAY_MS } from '@kinship/dunbar';
import type { JournalData } from './store';

export const BACKUP_AFTER_DAYS = 14;

/** Whether something was added or changed that a backup is more than two weeks late for. */
export function backupDue({ people, grounds, events }: Pick<JournalData, 'people' | 'grounds' | 'events'>, lastBackupAt: number | undefined, now: number): boolean {
  const changes = [...people.map((p) => p.updatedAt), ...grounds.map((g) => g.updatedAt), ...events.map((e) => e.at)].filter((at) => at > (lastBackupAt ?? 0));
  if (changes.length === 0) return false;
  // Never backed up: counted from the first thing added.
  const since = lastBackupAt ?? changes.reduce((min, at) => Math.min(min, at), now);
  return now - since > BACKUP_AFTER_DAYS * DAY_MS;
}
