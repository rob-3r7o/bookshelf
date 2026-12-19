// Port of lib/model/year_from_backup_v3.dart: rows of the `Year` table in a v3 backup's years.sql.
export interface YearFromBackupV3 {
  id: number | null;
  year: string | null;
  yearChallengeBooks: number | null;
  yearChallengePages: number | null;
}

function cast<T>(value: unknown, field: string, ok: (v: unknown) => boolean): T | null {
  if (value === null || value === undefined) return null;
  if (!ok(value)) throw new Error(`YearFromBackupV3: field "${field}" has the wrong type`);
  return value as T;
}
const isInt = (v: unknown) => typeof v === 'number' && Number.isInteger(v);

/** `YearFromBackupV3.fromJson`. */
export function yearFromBackupV3FromJson(json: Record<string, unknown>): YearFromBackupV3 {
  return {
    id: cast<number>(json.id, 'id', isInt),
    year: cast<string>(json.item_year, 'item_year', (v) => typeof v === 'string'),
    yearChallengeBooks: cast<number>(json.item_challenge_books, 'item_challenge_books', isInt),
    yearChallengePages: cast<number>(json.item_challenge_pages, 'item_challenge_pages', isInt),
  };
}
