// The rows of a collection of books: those of its cards and, when it is in sections, their
// headings. A book can have a card in several sections, so what has the focus, and where a range
// starts, is a place and not a book. Pure. No Dart counterpart.
import type { Book } from '../../model/book';

export interface CollectionSection {
  readonly key: string;
  readonly title: string;
  /** Each once, in the order of the list. */
  readonly books: readonly Book[];
}

/** Something that can have the focus: a card, or the heading of a section. */
export interface Place {
  readonly key: string;
  readonly row: number;
  /** Null: the heading. */
  readonly book: Book | null;
  readonly section: CollectionSection | null;
}

export interface CollectionRows {
  readonly places: readonly Place[];
  /** The first place of each row, and at the end how many places there are. */
  readonly starts: readonly number[];
  readonly indexOf: ReadonlyMap<string, number>;
}

export function collectionRows(
  books: readonly Book[],
  sections: readonly CollectionSection[] | undefined,
  closed: ReadonlySet<string>,
  columns: number,
): CollectionRows {
  const places: Place[] = [];
  const starts: number[] = [];
  const addCards = (some: readonly Book[], section: CollectionSection | null) =>
    some.forEach((book, i) => {
      if (i % columns === 0) starts.push(places.length);
      const id = book.id!;
      const key = section ? JSON.stringify([section.key, id]) : String(id);
      places.push({ key, row: starts.length - 1, book, section });
    });
  if (sections)
    for (const section of sections) {
      starts.push(places.length);
      const key = JSON.stringify([section.key]);
      places.push({ key, row: starts.length - 1, book: null, section });
      if (!closed.has(section.key)) addCards(section.books, section);
    }
  else addCards(books, null);
  starts.push(places.length);
  return { places, starts, indexOf: new Map(places.map(({ key }, i) => [key, i])) };
}

/** So many rows up or down, in the same column if that row has it; beyond the ends the last place. */
export function placeInRow({ places, starts }: CollectionRows, from: number, by: number): number {
  const row = places[from]!.row;
  const to = row + by;
  if (to < 0) return 0;
  if (to >= starts.length - 1) return places.length - 1;
  return Math.min(starts[to]! + from - starts[row]!, starts[to + 1]! - 1);
}

/** What had the focus, with all that was around it. */
export interface FocusedPlace {
  readonly places: readonly Place[];
  readonly index: number;
}

/**
 * The place itself or, when it has gone, the nearest one that is still there: first after and before
 * it in its section, up to the heading, then after and before that. Null: nothing of it is left.
 */
export function survivor({ places, index }: FocusedPlace, { indexOf }: CollectionRows) {
  const section = places[index]?.section?.key;
  const after = places.slice(index);
  const until = places.slice(0, index).reverse();
  const inSection = (place: Place) => place.section?.key === section;
  const candidates = [after.filter(inSection), until.filter(inSection), after, until].flat();
  return candidates.find(({ key }) => indexOf.has(key))?.key ?? null;
}
