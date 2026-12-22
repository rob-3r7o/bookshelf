// Port of lib/logic/bloc/challenge_bloc/challenge_bloc.dart: its storage (store: ./challenge-store.ts).
//
// Openreads keeps reading challenges in HydratedBloc state under `reading_challenges`:
// YearlyChallenge JSON objects joined by `|||||`, or null when none; the same string is written
// verbatim to `challenges.backup`. We keep that exact string, but store it in the database
// (web_meta) so a restore replaces books, covers and challenges in one transaction.
import type { SqlStatement } from '../../../database/sql-db';
import {
  currentCoverGeneration,
  withLibraryLock,
  type AsyncDb,
} from '../../../core/helpers/backup/backup-general';
import { YearlyChallenge } from '../../../model/yearly-challenge';
import type { LibraryEvents } from '../../../resources/library-events';

export const CHALLENGES_META_KEY = 'reading_challenges';
export const CHALLENGE_SEPARATOR = '|||||';
export interface ChallengeSnapshot {
  readonly raw: string | null;
  readonly challenges: readonly YearlyChallenge[];
  readonly coversGeneration: string;
}

/** Statement that sets (or clears, with null) the stored challenges string. */
export function saveChallengesStatement(raw: string | null): SqlStatement {
  return raw === null
    ? { sql: 'DELETE FROM web_meta WHERE key = ?', bind: [CHALLENGES_META_KEY] }
    : {
        sql:
          'INSERT INTO web_meta (key, value) VALUES (?, ?) ' +
          'ON CONFLICT(key) DO UPDATE SET value = excluded.value',
        bind: [CHALLENGES_META_KEY, raw],
      };
}

export class ChallengeStorage {
  constructor(
    private readonly db: AsyncDb,
    private readonly events: LibraryEvents,
  ) {}

  /** Raw `reading_challenges` string (what goes into `challenges.backup`). */
  async load(): Promise<string | null> {
    const row = (
      await this.db.select('SELECT value FROM web_meta WHERE key = ?', [CHALLENGES_META_KEY])
    )[0];
    return typeof row?.value === 'string' ? row.value : null;
  }

  /** `RestoreChallengesEvent` / `RemoveAllChallengesEvent` (null). */
  async save(raw: string | null): Promise<void> {
    if (raw !== null) parseChallenges(raw);
    await withLibraryLock(() => this.saveUnlocked(raw));
    this.events.emit({ kind: 'challenges' });
  }

  async list(): Promise<YearlyChallenge[]> {
    return parseChallenges(await this.load());
  }

  /** One locked view of goals and the restore token. */
  async getSnapshot(): Promise<ChallengeSnapshot> {
    return withLibraryLock(
      async () => {
        const raw = await this.load();
        const coversGeneration = await currentCoverGeneration(this.db);
        return { raw, challenges: parseChallenges(raw), coversGeneration };
      },
      { mode: 'shared' },
    );
  }

  /** Reject an editor based on old raw goals or a restore, even if raw goals match. */
  async changeIfUnchanged(
    year: number,
    books: number | null,
    pages: number | null,
    expected: Pick<ChallengeSnapshot, 'raw' | 'coversGeneration'>,
  ): Promise<'saved' | 'conflict'> {
    const entry = JSON.stringify(new YearlyChallenge(year, books, pages));
    parseChallenges(entry);
    const result = await withLibraryLock(async () => {
      const raw = await this.load();
      if (
        raw !== expected.raw ||
        (await currentCoverGeneration(this.db)) !== expected.coversGeneration
      )
        return 'conflict' as const;
      const kept =
        raw === null
          ? []
          : raw
              .split(CHALLENGE_SEPARATOR)
              .filter((s) => YearlyChallenge.fromJSON(parseObject(s)).year !== year);
      await this.saveUnlocked([...kept, entry].join(CHALLENGE_SEPARATOR));
      return 'saved' as const;
    });
    if (result === 'saved') this.events.emit({ kind: 'challenges' });
    return result;
  }

  /** `ChangeChallengeEvent`: replace the entry for `year` (moved to the end), or add it. */
  async change(year: number, books: number | null, pages: number | null): Promise<void> {
    const entry = JSON.stringify(new YearlyChallenge(year, books, pages));
    parseChallenges(entry); // same validation as save(): integers only
    // Read-modify-write under the library lock: concurrent changes and restores can't
    // overwrite each other.
    await withLibraryLock(async () => {
      const raw = await this.load();
      if (raw === null) return this.saveUnlocked(entry);
      const kept = raw
        .split(CHALLENGE_SEPARATOR)
        .filter((s) => YearlyChallenge.fromJSON(parseObject(s)).year !== year);
      return this.saveUnlocked([...kept, entry].join(CHALLENGE_SEPARATOR));
    });
    this.events.emit({ kind: 'challenges' });
  }

  private async saveUnlocked(raw: string | null): Promise<void> {
    await this.db.batch([saveChallengesStatement(raw)]);
  }
}

/** Parse a `reading_challenges` / `challenges.backup` string. Throws on malformed input. */
export function parseChallenges(raw: string | null): YearlyChallenge[] {
  if (raw === null) return [];
  return raw.split(CHALLENGE_SEPARATOR).map((s) => YearlyChallenge.fromJSON(parseObject(s)));
}

function parseObject(s: string): Record<string, unknown> {
  const v: unknown = JSON.parse(s);
  if (typeof v !== 'object' || v === null || Array.isArray(v)) {
    throw new Error('Challenge entry is not a JSON object');
  }
  return v as Record<string, unknown>;
}
