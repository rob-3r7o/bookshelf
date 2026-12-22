import { BookFormat, BookStatus } from '../../src/core/constants/enums/enums';
import { Book } from '../../src/model/book';
import { DartDateTime } from '../../src/model/dart-date-time';
import { Reading } from '../../src/model/reading';
import { ReadingTime } from '../../src/model/reading-time';
const added = DartDateTime.local(2020, 1, 1);

/** Fixed seed, four statuses/formats, ten years and 0–5 readings per book. */
export function mixedLibrary(seed = 4909): Book[] {
  let state = seed;
  const next = () => (state = (Math.imul(state, 1664525) + 1013904223) >>> 0) / 2 ** 32;
  return Array.from({ length: 2000 }, (_, i) => {
    const readings = Array.from({ length: i % 6 }, (_, j) => {
      const year = 2020 + ((i + j) % 10);
      const start = DartDateTime.local(year, 1, 1);
      const finish = j % 4 === 0 ? null : DartDateTime.local(year, 1 + (j % 12), 9);
      const custom = j % 3 === 0 ? ReadingTime.fromMilliSeconds(j % 2 ? -60_000 : 0) : null;
      return new Reading(start, finish, custom);
    });
    return new Book({
      id: i + 1,
      title: `Synthetic title ${i} ${'long '.repeat(i % 12)}`,
      author: `Synthetic author ${i}`,
      status: (i % 4) as BookStatus,
      bookFormat: (Math.floor(i / 4) % 4) as BookFormat,
      pages: i % 11 === 0 ? null : i % 13 === 0 ? 0 : Math.floor(next() * 900),
      rating: i % 7 === 0 ? null : Math.floor(next() * 11) * 5,
      deleted: i % 29 === 0,
      hasCover: i % 3 === 0,
      readings,
      dateAdded: added,
      dateModified: added,
    });
  });
}
