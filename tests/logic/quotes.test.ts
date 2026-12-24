import { describe, expect, it } from 'vitest';
import {
  addQuote,
  changeQuote,
  duplicateDraftSource,
  removeQuote,
  restoreQuote,
} from '../../src/logic/actions/book-actions';
import { allQuotes, searchQuotes } from '../../src/logic/quotes';
import type { Quote } from '../../src/model/quote';
import { Repository } from '../../src/resources/repository';
import { memoryLibrary } from '../helpers/library';
import { makeBook } from '../ui/helpers/books';

const quote = (text: string, day = '01', page: number | null = null): Quote => ({
  text,
  page,
  added: `2026-12-${day}T10:00:00.000Z`,
});
const texts = (list: readonly { quote: Quote }[]) => list.map((q) => q.quote.text);

describe('allQuotes and searchQuotes', () => {
  const books = [
    makeBook(1, { title: 'Low Tide', author: 'Ana Ruiz', quotes: [quote('Older'), quote('Same')] }),
    makeBook(2, { title: 'Paper', author: 'Bo', quotes: [quote('Été, enfin: the sea!', '09')] }),
    makeBook(3),
  ];
  const all = allQuotes(books);

  it('puts the newest first', () => {
    expect(texts(all)).toEqual(['Été, enfin: the sea!', 'Older', 'Same']);
    expect(new Set(all.map((q) => q.key)).size).toBe(3);
  });

  it('finds words without accents, case or marks, and by title and author', () => {
    expect(texts(searchQuotes(all, 'ete enfin'))).toEqual(['Été, enfin: the sea!']);
    expect(texts(searchQuotes(all, 'LOW tide'))).toEqual(['Older', 'Same']);
    expect(texts(searchQuotes(all, 'bo'))).toEqual(['Été, enfin: the sea!']);
    expect(searchQuotes(all, 'nothing')).toEqual([]);
  });

  it('shows all of them without words, and none for marks alone', () => {
    expect(searchQuotes(all, '  ')).toBe(all);
    expect(searchQuotes(all, '!?')).toEqual([]);
  });
});

describe('the actions', () => {
  async function setup(...quotes: Quote[]) {
    const repo = new Repository(await memoryLibrary());
    const id = await repo.insertBook(makeBook(0, { id: null, quotes }));
    const stored = async () => (await repo.getBook(id))!.quotes;
    return { repo, id, stored };
  }

  it('add, change, remove and put back in place', async () => {
    const [a, b, c] = [quote('a', '01', 5), quote('b', '02'), quote('c', '03')];
    const { repo, id, stored } = await setup(a, b);
    await addQuote(repo, id, c);
    expect(await stored()).toEqual([a, b, c]);
    const changed = { ...b, text: 'B', page: 7 };
    expect(await changeQuote(repo, id, b, changed)).toBe(true);
    expect(await removeQuote(repo, id, changed)).toBe(true);
    expect(await stored()).toEqual([a, c]);
    await restoreQuote(repo, id, changed, 1);
    expect(await stored()).toEqual([a, changed, c]);
  });

  it('put a quote back once when Undo is pressed twice', async () => {
    const [a, b] = [quote('a', '01', 5), quote('b', '02')];
    const { repo, id, stored } = await setup(a, b);
    await removeQuote(repo, id, a);
    const undo = () => restoreQuote(repo, id, a, 0);
    expect(await Promise.all([undo(), undo()])).toEqual([true, true]);
    expect(await stored()).toEqual([a, b]);
  });

  it('write nothing when the quote was changed elsewhere', async () => {
    const { repo, id, stored } = await setup(quote('now'));
    expect(await changeQuote(repo, id, quote('before'), quote('mine'))).toBe(false);
    expect(await removeQuote(repo, id, quote('before'))).toBe(false);
    expect(texts((await stored()).map((q) => ({ quote: q })))).toEqual(['now']);
  });

  it('a duplicate starts without quotes and progress, and stays in its series', () => {
    const copy = duplicateDraftSource(
      makeBook(1, {
        series: 'Saga',
        seriesNumber: 2,
        quotes: [quote('a')],
        progress: [{ day: '2026-12-01', unit: 'page', value: 3 }],
      }),
      Date.now,
    );
    expect(copy).toMatchObject({ series: 'Saga', seriesNumber: 2, quotes: [], progress: [] });
  });
});
