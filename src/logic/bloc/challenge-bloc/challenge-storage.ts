// Storage half of lib/logic/bloc/challenge_bloc/challenge_bloc.dart.
//
// Openreads keeps reading challenges outside SQLite, in HydratedBloc state under
// `reading_challenges`: YearlyChallenge JSON objects joined by `|||||`, or null when none.
// The same string is written verbatim to `challenges.backup`. We keep that exact format.
import { YearlyChallenge } from '../../../model/yearly-challenge';

export const CHALLENGES_STORAGE_KEY = 'bookshelf:reading_challenges';
export const CHALLENGE_SEPARATOR = '|||||';

/** The subset of the Web Storage API we use (localStorage in the app, a Map in tests). */
export interface KeyValueStorage {
  getItem(key: string): string | null;
  setItem(key: string, value: string): void;
  removeItem(key: string): void;
}

export class ChallengeStorage {
  constructor(private readonly storage: KeyValueStorage) {}

  /** Raw `reading_challenges` string (what goes into `challenges.backup`). */
  load(): string | null {
    return this.storage.getItem(CHALLENGES_STORAGE_KEY);
  }

  /** `RestoreChallengesEvent` / `RemoveAllChallengesEvent` (null). */
  save(raw: string | null): void {
    if (raw === null) this.storage.removeItem(CHALLENGES_STORAGE_KEY);
    else this.storage.setItem(CHALLENGES_STORAGE_KEY, raw);
  }

  list(): YearlyChallenge[] {
    return parseChallenges(this.load());
  }

  /** `ChangeChallengeEvent`: replace the entry for `year` (moved to the end), or add it. */
  change(year: number, books: number | null, pages: number | null): void {
    const entry = JSON.stringify(new YearlyChallenge(year, books, pages));
    const raw = this.load();
    if (raw === null) {
      this.save(entry);
      return;
    }
    const kept = raw
      .split(CHALLENGE_SEPARATOR)
      .filter((s) => YearlyChallenge.fromJSON(parseObject(s)).year !== year);
    this.save([...kept, entry].join(CHALLENGE_SEPARATOR));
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
