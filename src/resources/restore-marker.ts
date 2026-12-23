// The "restore running" marker (plans/phase-5a.md contract 6). A page can be killed without any
// error, e.g. by iOS when memory runs out. The marker names the cover generation the restore was
// going to switch to, so the next start can tell whether it went through. It is information only:
// failing to write or remove it never fails a restore. No Dart equivalent.
import {
  currentCoverGeneration,
  withLibraryLock,
  type AsyncDb,
} from '../core/helpers/backup/backup-general';

const META_KEY = 'restore_running';

/** Caller holds the library lock. */
export async function markRestoreRunning(db: AsyncDb, generation: string): Promise<void> {
  await db
    .batch([
      {
        sql:
          'INSERT INTO web_meta (key, value) VALUES (?, ?) ' +
          'ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        bind: [META_KEY, generation],
      },
    ])
    .catch((e: unknown) => console.warn('Restore marker not written', e));
}

/** Only the marker of that restore: a newer one may be running by now. */
export async function clearRestoreMarker(db: AsyncDb, generation: string): Promise<void> {
  await db
    .batch([
      { sql: 'DELETE FROM web_meta WHERE key = ? AND value = ?', bind: [META_KEY, generation] },
    ])
    .catch((e: unknown) => console.warn('Restore marker not removed', e));
}

export interface InterruptedRestore {
  outcome: 'completed' | 'not-completed';
  /** For `clearRestoreMarker`, once the user has seen it. */
  generation: string;
}

/**
 * How a restore ended that never reported back; null if there is none. The lock makes this wait
 * for a restore that is still running. Stays until `clearRestoreMarker` or the next restore.
 */
export function interruptedRestore(db: AsyncDb): Promise<InterruptedRestore | null> {
  return withLibraryLock(
    async () => {
      const row = (await db.select('SELECT value FROM web_meta WHERE key = ?', [META_KEY]))[0];
      if (!row) return null;
      const generation = String(row.value);
      const completed = generation === (await currentCoverGeneration(db));
      return { outcome: completed ? 'completed' : 'not-completed', generation };
    },
    { mode: 'shared' },
  );
}
