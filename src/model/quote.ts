// A passage saved from a book (plans/phase-9.md contract 6). No Dart counterpart.
// A book's quotes are stored in `bs_quotes` as a JSON list, in the order they were added.

export interface Quote {
  readonly text: string;
  readonly page: number | null;
  /** When it was added, as an ISO date and time. */
  readonly added: string;
}

export const QUOTE_MAX_LENGTH = 5000;

/** Damaged quotes are left out: they must not make a book unreadable. */
export function parseQuotes(raw: unknown): readonly Quote[] {
  if (typeof raw !== 'string' || raw === '') return [];
  let list: unknown;
  try {
    list = JSON.parse(raw);
  } catch {
    return [];
  }
  if (!Array.isArray(list)) return [];
  return list.flatMap((item: unknown): Quote[] => {
    if (typeof item !== 'object' || item === null) return [];
    const { text, page, added } = item as Record<string, unknown>;
    if (typeof text !== 'string' || text.trim() === '') return [];
    return [
      {
        text,
        page: Number.isSafeInteger(page) && (page as number) >= 0 ? (page as number) : null,
        added: typeof added === 'string' ? added : '',
      },
    ];
  });
}

export const quotesToString = (quotes: readonly Quote[]): string | null =>
  quotes.length === 0
    ? null
    : JSON.stringify(quotes.map(({ text, page, added }) => ({ text, page, added })));
