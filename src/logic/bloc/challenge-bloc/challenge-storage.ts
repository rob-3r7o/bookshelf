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
import { YearlyChallenge, type MonthlyGoal } from '../../../model/yearly-challenge';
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
    monthly?: MonthlyGoal | null,
  ): Promise<'saved' | 'conflict'> {
    parseChallenges(JSON.stringify(new YearlyChallenge(year, books, pages)));
    const result = await withLibraryLock(async () => {
      const raw = await this.load();
      if (
        raw !== expected.raw ||
        (await currentCoverGeneration(this.db)) !== expected.coversGeneration
      )
        return 'conflict' as const;
      await this.saveUnlocked(withYear(raw, year, books, pages, monthly));
      return 'saved' as const;
    });
    if (result === 'saved') this.events.emit({ kind: 'challenges' });
    return result;
  }

  /**
   * `ChangeChallengeEvent`: replace the entry for `year` (moved to the end), or add it. Without
   * `monthly` the year keeps the monthly goal it has; null removes it.
   */
  async change(
    year: number,
    books: number | null,
    pages: number | null,
    monthly?: MonthlyGoal | null,
  ): Promise<void> {
    // The same validation as save(): integers only.
    parseChallenges(JSON.stringify(new YearlyChallenge(year, books, pages)));
    // Read-modify-write under the library lock: concurrent changes and restores can't
    // overwrite each other.
    await withLibraryLock(async () => {
      await this.saveUnlocked(withYear(await this.load(), year, books, pages, monthly));
    });
    this.events.emit({ kind: 'challenges' });
  }

  private async saveUnlocked(raw: string | null): Promise<void> {
    await this.db.batch([saveChallengesStatement(raw)]);
  }
}

/**
 * `raw` with the goal of `year` replaced by this one, at the end; the other years keep their text.
 * `monthly` undefined: the year keeps the monthly goal of its first entry, the one that is shown.
 */
function withYear(
  raw: string | null,
  year: number,
  books: number | null,
  pages: number | null,
  monthly: MonthlyGoal | null | undefined,
): string {
  const entries = (raw === null ? [] : raw.split(CHALLENGE_SEPARATOR)).map((text) => ({
    text,
    goal: YearlyChallenge.fromJSON(parseObject(text)),
  }));
  const had = entries.find((entry) => entry.goal.year === year)?.goal.monthly ?? null;
  const next = new YearlyChallenge(year, books, pages, monthly === undefined ? had : monthly);
  return [
    ...entries.filter((entry) => entry.goal.year !== year).map((entry) => entry.text),
    JSON.stringify(next),
  ].join(CHALLENGE_SEPARATOR);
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
