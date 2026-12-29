// What a field said in the other library, when a merge found two different values
// (core/helpers/merge/merge-book.ts): the later one is shown, this one stays with the book until the
// reader uses or deletes it. Stored in `bs_versions` as a JSON list. No Dart counterpart.

/** The columns that can have another version, and what they hold. */
const COLUMNS: Readonly<Record<string, 'string' | 'number'>> = {
  title: 'string',
  subtitle: 'string',
  author: 'string',
  description: 'string',
  status: 'number',
  rating: 'number',
  pages: 'number',
  publisher: 'string',
  publication_year: 'number',
  isbn: 'string',
  olid: 'string',
  my_review: 'string',
  notes: 'string',
  book_type: 'string',
  bs_series: 'string',
  bs_series_number: 'number',
};

export type VersionValues = Readonly<Record<string, string | number | null>>;

export interface OtherVersion {
  /** By column. One field, which is one column; a series comes with its number. */
  readonly values: VersionValues;
  /** When the book it comes from was last changed, as an ISO date and time; '' when not known. */
  readonly changed: string;
}

function valuesOf(raw: unknown): VersionValues | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const values = raw as Record<string, unknown>;
  const fits = (column: string) =>
    Object.hasOwn(COLUMNS, column) && typeof values[column] === COLUMNS[column];
  const columns = Object.keys(values);
  if (fits('bs_series')) {
    const { bs_series_number: number = null } = values;
    return columns.length <= 2 && (number === null || fits('bs_series_number'))
      ? { bs_series: values.bs_series as string, bs_series_number: number as number | null }
      : null;
  }
  const [column] = columns;
  return columns.length === 1 &&
    column !== 'bs_series_number' &&
    fits(column!) &&
    values[column!] !== ''
    ? (values as VersionValues)
    : null;
}

/** Damaged versions are left out: they must not make a book unreadable. */
export function parseVersions(raw: unknown): readonly OtherVersion[] {
  if (typeof raw !== 'string' || raw === '') return [];
  try {
    const list: unknown = JSON.parse(raw);
    if (!Array.isArray(list)) return [];
    return list.flatMap((item: unknown): OtherVersion[] => {
      const { values: said, changed } = (item ?? {}) as Record<string, unknown>;
      const values = valuesOf(said);
      return values ? [{ values, changed: typeof changed === 'string' ? changed : '' }] : [];
    });
  } catch {
    return [];
  }
}

export const versionsToString = (versions: readonly OtherVersion[]): string | null =>
  versions.length === 0
    ? null
    : JSON.stringify(versions.map(({ values, changed }) => ({ values, changed })));
