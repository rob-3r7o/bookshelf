// When to suggest a backup (plans/phase-5a.md contract 10, decision 4). No Dart equivalent: on the
// web the browser can delete a site's data. The library is "dirty" when its content revision is not
// the last backup's; the reminder shows when it is dirty, has books, and the quiet time is over:
// 30 days after a backup, 7 after "Later" or after the library first had books.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Library } from '../core/helpers/backup/backup-general';
import { contentRevision, libraryId } from '../resources/content-revision';
import { isRecord, optBool, prefPersistence, type PrefOptions } from './persist';

const DAY = 24 * 60 * 60_000;
export const BACKUP_MAX_AGE_MS = 30 * DAY;
export const REMINDER_PAUSE_MS = 7 * DAY;
/** Small corrections of the clock are no reason to shorten the quiet time. */
const CLOCK_TOLERANCE_MS = DAY;

interface Persisted {
  enabled: boolean;
  /** The database the rest is about (`libraryId`); null: not known yet. */
  libraryId: string | null;
  /** When the library was read for the last backup; null: never made. */
  lastBackupAt: number | null;
  /** Content revision of the last backup, or of a backup file restored since. */
  lastRevision: number | null;
  /** No reminder before this time; null: the library has had no books yet. */
  quietUntil: number | null;
  /** Latest time seen, to notice a clock that went backwards. */
  lastSeen: number;
}

export interface BackupReminderState extends Persisted {
  /** The library has been read: `due`, `dirty` and `revision` mean something. */
  loaded: boolean;
  /** `start` has asked for the library and no answer is in yet: `due` is about to be decided. */
  reading: boolean;
  /** The library's content revision, to compare with a ready file's. */
  revision: number | null;
  /** Show the reminder. */
  due: boolean;
  /** The library changed since the last backup (true when none was ever made). */
  dirty: boolean;
  setEnabled(enabled: boolean): void;
  /** "Later". */
  snooze(): void;
  /** The user has a file holding `revision`, read at `at`. An older one changes nothing. */
  recordBackup(revision: number, at: number): void;
  /** The library now equals a backup file the user has. */
  recordRestoredFile(revision: number): void;
  /** Reads the library and the clock again. */
  refresh(): Promise<void>;
  /** Follows library changes and the page becoming visible; returns the stop function. */
  start(): () => void;
}

const time = (v: unknown): number | null =>
  typeof v === 'number' && Number.isFinite(v) && v >= 0 ? v : null;

const codec = {
  fromJson: (json: unknown): Persisted | null =>
    isRecord(json)
      ? {
          enabled: optBool(json, 'enabled', true),
          libraryId: typeof json.library_id === 'string' ? json.library_id : null,
          lastBackupAt: time(json.last_backup_at),
          lastRevision: time(json.last_revision),
          quietUntil: time(json.quiet_until),
          lastSeen: time(json.last_seen) ?? 0,
        }
      : null,
  toJson: (p: Persisted) => ({
    enabled: p.enabled,
    library_id: p.libraryId,
    last_backup_at: p.lastBackupAt,
    last_revision: p.lastRevision,
    quiet_until: p.quietUntil,
    last_seen: p.lastSeen,
  }),
};

export function createBackupReminderStore(
  lib: Pick<Library, 'db' | 'events'>,
  prefs?: PrefOptions,
): StoreApi<BackupReminderState> {
  const persist = prefPersistence<Persisted>('BackupReminder', codec, prefs);
  let library: { id: string; revision: number; hasBooks: boolean } | null = null;
  let reads = 0;

  return createStore<BackupReminderState>((set, get) => {
    /** Applies a change, then the clock and the library. The only place that saves. */
    const update = (change: Partial<Persisted> = {}) => {
      const { enabled, libraryId, lastBackupAt, lastRevision, quietUntil, lastSeen } = get();
      const old: Persisted = {
        enabled,
        libraryId,
        lastBackupAt,
        lastRevision,
        quietUntil,
        lastSeen,
      };
      const next: Persisted = { ...old, ...change };
      const now = Date.now();
      if (library && next.libraryId !== library.id) {
        // Another database, e.g. the browser deleted the old one: its backups say nothing here.
        if (next.libraryId !== null)
          Object.assign(next, { lastBackupAt: null, lastRevision: null, quietUntil: null });
        next.libraryId = library.id;
      }
      if (now < next.lastSeen - CLOCK_TOLERANCE_MS) {
        // The clock went back: the quiet time could last for months.
        next.lastSeen = now;
        if (next.lastBackupAt !== null) next.lastBackupAt = Math.min(next.lastBackupAt, now);
        if (next.quietUntil !== null)
          next.quietUntil = Math.min(next.quietUntil, now + REMINDER_PAUSE_MS);
      } else if (now > next.lastSeen) next.lastSeen = now;
      if (next.quietUntil === null && library?.hasBooks) next.quietUntil = now + REMINDER_PAUSE_MS;

      const dirty = library !== null && library.revision !== next.lastRevision;
      const due =
        next.enabled &&
        dirty &&
        library!.hasBooks &&
        next.quietUntil !== null &&
        now >= next.quietUntil;
      set({
        ...next,
        dirty,
        due,
        loaded: library !== null,
        revision: library?.revision ?? null,
        ...(library && { reading: false }),
      });
      // The time alone is saved once an hour at most.
      const changed =
        next.lastSeen - old.lastSeen >= 60 * 60_000 ||
        next.lastSeen < old.lastSeen ||
        next.enabled !== old.enabled ||
        next.libraryId !== old.libraryId ||
        next.lastBackupAt !== old.lastBackupAt ||
        next.lastRevision !== old.lastRevision ||
        next.quietUntil !== old.quietUntil;
      if (changed) persist.save(next);
    };

    const refresh = async () => {
      const read = ++reads;
      const [id, revision, rows] = await Promise.all([
        libraryId(lib.db),
        contentRevision(lib.db),
        lib.db.select('SELECT EXISTS (SELECT 1 FROM booksTable WHERE deleted = 0) AS some'),
      ]);
      if (read !== reads) return; // a later read is on its way
      library = { id, revision, hasBooks: Number(rows[0]?.some) === 1 };
      update();
    };
    /** A revision seen elsewhere: the library is at least there, also before the next read. */
    const atLeast = (revision: number) => {
      if (library) library.revision = Math.max(library.revision, revision);
    };
    const refreshQuietly = () =>
      void refresh().catch((e: unknown) => {
        console.warn('Backup reminder not updated', e);
        set({ reading: false }); // Home must not wait for an answer that will not come
      });

    return {
      ...(persist.load() ?? {
        enabled: true,
        libraryId: null,
        lastBackupAt: null,
        lastRevision: null,
        quietUntil: null,
        lastSeen: 0,
      }),
      loaded: false,
      reading: false,
      revision: null,
      due: false,
      dirty: false,
      setEnabled: (enabled) => update({ enabled }),
      snooze: () => update({ quietUntil: Date.now() + REMINDER_PAUSE_MS }),
      recordBackup(revision, at) {
        // Revisions only grow, so a smaller one is an older backup finishing late.
        if (revision < (get().lastRevision ?? 0)) return;
        atLeast(revision);
        // Never in the future: a clock that was wrong must not silence the reminder.
        const last = Math.min(Date.now(), Math.max(at, get().lastBackupAt ?? 0));
        update({
          lastRevision: revision,
          lastBackupAt: last,
          quietUntil: last + BACKUP_MAX_AGE_MS,
        });
        refreshQuietly();
      },
      recordRestoredFile(revision) {
        if (revision < (get().lastRevision ?? 0)) return;
        atLeast(revision);
        update({ lastRevision: revision });
        refreshQuietly();
      },
      refresh,
      start() {
        if (!library) set({ reading: true });
        refreshQuietly();
        const unsubscribe = lib.events.subscribe(refreshQuietly);
        const onVisible = () => {
          if (!document.hidden) update();
        };
        globalThis.document?.addEventListener('visibilitychange', onVisible);
        return () => {
          unsubscribe();
          globalThis.document?.removeEventListener('visibilitychange', onVisible);
        };
      },
    };
  });
}
