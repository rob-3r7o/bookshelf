import { describe, expect, it } from 'vitest';
import { authorsOf, finderOf } from '../../../src/model/discover/finder';
import { catalogueOf, testCatalogue } from '../../helpers/discover-data';

const catalogue = testCatalogue();
const finder = finderOf(catalogue);
const titleAt = (at: number) => (at < 0 ? null : catalogue.title[at]);

describe('finder', () => {
  it('knows the works', () => {
    expect(titleAt(finder.byWork(11))).toBe('Murder at Pier Nine');
    expect(finder.byWork(77777)).toBe(-1);
  });

  it('finds every book by its own title and author', () => {
    catalogue.title.forEach((title, at) =>
      expect(finder.byName(title, authorsOf(catalogue, at)), title).toBe(at),
    );
  });

  it.each([
    ['the salt crown', 'Holloway, Mira', 'The Salt Crown'],
    ['La corona di sale', 'Mira Holloway', 'The Salt Crown'],
    ['Die Salzkrone: Roman', 'M. Holloway', 'The Salt Crown'],
    ['The Pier Nine Mystery', 'Clara Voss', 'Murder at Pier Nine'],
    ['Inspector Lund: The Silent Ferry', 'Clara Voss', 'The Silent Ferry'],
    ["Everyone's Summer", 'Ada Bellamy', 'Everyone’s Summer'],
    ['The Ninth Witness', 'Paul Rey & Nadia Brandt', 'The Ninth Witness'],
  ])('finds %s by %s', (title, author, found) =>
    expect(titleAt(finder.byName(title, author))).toBe(found),
  );

  it.each([
    ['The Salt Crown', 'Edwin Marsh'],
    ['The Salt Crown', ''],
    ['', 'Mira Holloway'],
    ['A Novel', 'Mira Holloway'],
  ])('does not find %j by %j', (title, author) => expect(finder.byName(title, author)).toBe(-1));

  it('takes the most read of several, and a whole title before a part of one', () => {
    const books = catalogueOf([
      { work: 1, title: 'Tides: The Early Stories', author: 'Ann Lee', readers: 90 },
      { work: 2, title: 'Tides', author: 'Ann Lee', readers: 50 },
      { work: 3, title: 'Tides', author: 'Ann Lee', readers: 60 },
    ]);
    expect(books.work[finderOf(books).byName('Tides', 'Ann Lee')]).toBe(3);
  });
});
