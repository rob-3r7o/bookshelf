// Made-up works and rated books for the tests of the catalogue's builder.
import type { RatedBook } from '../../../scripts/discover/goodbooks';
import { splitSeries } from '../../../scripts/discover/goodbooks';
import type { Work } from '../../../scripts/discover/work-doc';

/** A work with one author, whose key is made from the name. */
export function work(id: number, title: string, author: string, more: Partial<Work> = {}): Work {
  const authors = author
    .split(', ')
    .filter((name) => name !== '')
    .map((name) => ({
      key: `OL${[...name].reduce((sum, c) => sum * 7 + c.codePointAt(0)!, 1) % 1e9}A`,
      name,
    }));
  return {
    id,
    title,
    subtitle: '',
    authors,
    year: 2001,
    years: [more.year ?? 2001],
    cover: id,
    coverEdition: 0,
    pages: 300,
    subjects: ['Fiction'],
    languages: ['eng'],
    readers: 100,
    read: 20,
    ratings: 10,
    stars: 4,
    editions: 5,
    series: null,
    goodreads: [],
    wikidata: false,
    others: [],
    ...more,
  };
}

/** A book of the ratings; its series stands in brackets behind the title, as there. */
export function rated(
  id: number,
  full: string,
  author: string,
  more: Partial<RatedBook> = {},
): RatedBook {
  const { title, series } = splitSeries(full);
  return {
    id,
    goodreadsWork: id * 7,
    goodreads: [id * 10],
    isbn: '',
    title,
    original: title,
    authors: author.split(', '),
    year: 2001,
    language: 'eng',
    ratings: 100_000 - id,
    series,
    shelves: new Map([['fiction', 100]]),
    ...more,
  };
}
