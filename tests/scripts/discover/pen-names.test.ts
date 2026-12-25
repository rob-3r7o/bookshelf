import { describe, expect, it } from 'vitest';
import type { More, Rated } from '../../../scripts/discover/choose';
import {
  namedLikeSeries,
  namesShown,
  pensOf,
  withTwoNames,
} from '../../../scripts/discover/pen-names';
import { noState } from '../../../scripts/discover/state';
import { rated, work } from './works';

describe('the name on a book', () => {
  // Real people, because the case is real: Open Library has one number for each.
  const authors = new Map([
    ['J.D. Robb', new Set(['OL18977A'])],
    ['Nora Roberts', new Set(['OL18977A'])],
    ['Richard Bachman', new Set(['OL19981A'])],
    ['Stephen King', new Set(['OL19981A'])],
    ['Haruki Murakami', new Set(['OL2632116A'])],
    ['Anthony Robbins', new Set(['OL1A'])],
    ['Carolyn Keene', new Set(['OL21218A'])],
  ]);
  const ratings = new Map([
    ['Stephen King', 900],
    ['Richard Bachman', 90],
  ]);
  const nameOf = namesShown(authors, ratings);

  it('is the main one where nothing says that it came out under the other', () => {
    expect(nameOf({ key: 'OL19981A', name: 'Stephen King' })).toBe('Stephen King');
    expect(nameOf({ key: 'OL18977A', name: 'Nora Roberts' })).toBe('Nora Roberts');
    // Whoever comes last in the list of the ratings.
    const turned = namesShown(new Map([...authors].reverse()), ratings);
    expect(turned({ key: 'OL19981A', name: 'Stephen King' })).toBe('Stephen King');
  });

  it('is written as the ratings write it', () => {
    expect(nameOf({ key: 'OL1A', name: 'Tony Robbins' })).toBe('Anthony Robbins');
    expect(nameOf({ key: 'OL2632116A', name: '村上春樹' })).toBe('Haruki Murakami');
    expect(nameOf({ key: 'OL9A', name: 'Ann Lee' })).toBeUndefined();
  });

  it('is the exact one of two that are alike', () => {
    const both = new Map([
      ['Victoria Schwab', new Set(['OL2A'])],
      ['V.E. Schwab', new Set(['OL2A'])],
    ]);
    const shown = namesShown(both, new Map([['Victoria Schwab', 9]]));
    expect(shown({ key: 'OL2A', name: 'V. E. Schwab' })).toBe('V.E. Schwab');
  });

  it('is that of the detective where several wrote as one', () => {
    const author = nameOf({ key: 'OL21218A', name: 'Leslie McFarlane' })!;
    expect(author).toBe('Carolyn Keene');
    const of = (subject: string): More => ({
      work: work(1, 'The Tower', 'Leslie McFarlane', { subjects: [subject] }),
      author,
      year: 1927,
      worth: 0.5,
      kind: 'known',
    });
    const more = [
      of('Hardy Boys (Fictitious characters)'),
      of('Drew, Nancy (Fictitious character)'),
    ];
    const names = namedLikeSeries(more, [], noState()).map((one) => one.author);
    expect(names).toEqual(['Franklin W. Dixon', 'Carolyn Keene']);
  });

  it('has a second one only where Wikidata says that both are one person', () => {
    const book = (id: number, name: string, key: string, own: string): Rated => ({
      book: rated(id, `Book ${id}`, name),
      work: work(id, `Book ${id}`, own, { authors: [{ key, name: own }] }),
      doubles: [],
    });
    const list = [
      book(1, 'J.D. Robb', 'OL18977A', 'Nora Roberts'),
      book(2, 'Nora Roberts', 'OL18977A', 'Nora Roberts'),
      book(3, 'Malcolm X', 'OL217730A', 'Alex Haley'),
      book(4, 'Daniel Handler', 'OL20588A', 'Lemony Snicket'),
      book(5, 'Madeleine Wickham', 'OL39872A', 'Sophie Kinsella'),
      book(6, 'Robin Cook', 'OL3A', 'Lisa Jackson'),
      book(7, 'Ann Lee', 'OL4A', 'Lee, Ann'),
    ];
    expect(withTwoNames(list)).toEqual(['OL18977A', 'OL217730A', 'OL20588A', 'OL39872A', 'OL3A']);
    const state = noState();
    const person = (key: string, name: string, pens: string[], also: string[] = []) =>
      state.people.set(key, { name, pens, also });
    person('OL18977A', 'Nora Roberts', ['Nora Roberts', 'J. D. Robb', 'Jill March']);
    person('OL217730A', 'Alex Haley', []);
    person('OL20588A', 'Daniel Handler', ['Lemony Snicket']);
    person('OL39872A', 'Sophie Kinsella', [], ['Madeleine Sophie Wickham']);
    expect(pensOf(list, state, ({ name }) => name)).toEqual([
      ['J.D. Robb', 'Nora Roberts'],
      ['Lemony Snicket', 'Daniel Handler'],
      ['Madeleine Wickham', 'Sophie Kinsella'],
    ]);
  });

  it('is that of the series', () => {
    const key = { authors: [{ key: 'OL18977A', name: 'Nora Roberts' }] };
    const known: Rated[] = [
      {
        book: rated(1, 'Naked in Death (In Death, #1)', 'J.D. Robb'),
        work: work(1, 'Naked in Death', 'Nora Roberts', key),
        doubles: [],
      },
      {
        book: rated(2, 'Glory in Death (In Death, #2)', 'J.D. Robb'),
        work: work(4, 'Glory in Death', 'Nora Roberts', key),
        doubles: [],
      },
      // One retelling under another name says nothing about the other volumes.
      {
        book: rated(5, 'The One Retold (The One, #1)', 'Ronald Holt'),
        work: work(5, 'The One Retold', 'Nora Roberts', key),
        doubles: [],
      },
    ];
    const other = (id: number, title: string, series: string): More => ({
      work: work(id, title, 'Nora Roberts', { ...key, series: { name: series, number: 40 } }),
      author: 'Nora Roberts',
      year: 2015,
      worth: 0.5,
      kind: 'new',
    });
    const more = [other(2, 'Devoted in Death', 'In Death'), other(3, 'Year One', 'The One')];
    const names = namedLikeSeries(more, known, noState()).map(({ author }) => author);
    expect(names).toEqual(['J.D. Robb', 'Nora Roberts']);
  });
});
