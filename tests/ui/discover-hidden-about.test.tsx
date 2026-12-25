// The two quiet pages of Discover: the books marked "Not interested", and how the suggestions come
// about (plans/phase-10.md contract 11).
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { openDiscover, own } from './helpers/discover';

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const HIDDEN = [
  { key: 'OL11W', title: 'Murder at Pier Nine', author: 'Clara Voss' },
  { key: '9004', title: 'Paper Boats', author: 'Lucia Ferri' },
  { key: 'OL22W', title: 'The Patient Ocean', author: 'Ines Duarte' },
];
const titles = () =>
  screen.queryAllByTestId('hidden-book').map((row) => within(row).getByRole('link').textContent);

describe('the hidden books', () => {
  it('are there with the latest first, each with a way back', async () => {
    const { stores } = await openDiscover('/discover/hidden', { hidden: HIDDEN });
    await screen.findAllByTestId('hidden-book');
    expect(screen.getByRole('heading', { level: 1 }).textContent).toBe('Hidden books');
    expect(titles()).toEqual(['The Patient Ocean', 'Paper Boats', 'Murder at Pier Nine']);
    expect(screen.getByText('Hidden books: 3')).toBeTruthy();
    expect(screen.getByRole('link', { name: 'Paper Boats' }).getAttribute('href')).toBe(
      '/discover/book/9004',
    );

    fireEvent.click(screen.getByRole('button', { name: 'Show again: Paper Boats' }));
    expect(titles()).toEqual(['The Patient Ocean', 'Murder at Pier Nine']);
    expect(stores.discoverPrefs.getState().hidden).toHaveLength(2);
    // The focus goes to the book that has taken its place.
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Show again: Murder at Pier Nine' }),
    );

    const undo = await screen.findByRole('button', { name: 'Undo' });
    undo.focus();
    fireEvent.click(undo);
    expect(titles()).toHaveLength(3);
    expect(document.activeElement).toBe(
      screen.getByRole('button', { name: 'Show again: Paper Boats' }),
    );
  });

  it('that are none any more leave a word and the way to Discover', async () => {
    await openDiscover('/discover/hidden', { hidden: HIDDEN.slice(0, 1) });
    fireEvent.click(await screen.findByRole('button', { name: /^Show again/ }));
    expect(titles()).toEqual([]);
    expect(screen.getByTestId('hidden-intro').textContent).toMatch(/^No hidden books/);
    expect(document.activeElement).toBe(screen.getByRole('heading', { level: 1 }));
    expect(screen.getByRole('link', { name: 'Back to Discover' })).toBeTruthy();
  });

  it('are shown a hundred at a time', async () => {
    const many = Array.from({ length: 120 }, (_, i) => ({
      key: `OL${i + 1000}W`,
      title: `Book ${i}`,
      author: 'A',
    }));
    await openDiscover('/discover/hidden', { hidden: many });
    expect(await screen.findAllByTestId('hidden-book')).toHaveLength(100);
    expect(titles()[0]).toBe('Book 119');
    fireEvent.click(screen.getByRole('button', { name: 'Show more' }));
    expect(titles()).toHaveLength(120);
    // The button is gone: the focus is at the first of the new ones.
    expect(document.activeElement?.textContent).toBe('Book 19');
  });
});

describe('about these suggestions', () => {
  it('says what they rest on, how old the data is and whose it is', async () => {
    await openDiscover('/discover/about', {
      books: [own(1, { rating: 50 }), own(4, { rating: 45 }), own(5, { rating: 45 })],
    });
    const basis = await screen.findByTestId('basis');
    expect(basis.textContent).toContain(
      'Books in your library: 3 · Recognised in the catalogue: 3',
    );
    expect(basis.textContent).toMatch(/Your genres: .*Fantasy/);
    expect(within(basis).getByRole('link', { name: 'The Salt Crown' }).getAttribute('href')).toBe(
      '/book/1',
    );
    const main = screen.getByRole('main');
    await waitFor(() => expect(main.textContent).toContain('Charts, Italy: December 25, 2026'));
    expect(main.textContent).toContain('Catalogue of books: December 25, 2026');
    expect(main.textContent).toContain('Your books, ratings and lists never leave it.');
    // The licence of the ratings asks for the name, the licence and that they were changed.
    const ratings = within(main).getByText(/goodbooks-10k by Zygmunt Zając/);
    expect(ratings.textContent).toMatch(/CC BY-SA 4\.0, changed/);
    expect(within(main).getByRole('link', { name: 'CC BY-SA 4.0' }).getAttribute('href')).toBe(
      'https://creativecommons.org/licenses/by-sa/4.0/',
    );
    expect(within(main).getByRole('link', { name: 'Hidden books' }).getAttribute('href')).toBe(
      '/discover/hidden',
    );
  });

  it('is whole at once after Back, so that its place can be found again', async () => {
    const { go, store } = await openDiscover('/discover/about');
    await screen.findByTestId('basis');
    await go('/statistics');
    // The engine takes its time.
    store.setState({ basis: () => new Promise(() => {}) });
    await go(-1);
    expect(screen.getByTestId('basis').textContent).toContain('The Salt Crown');
  });

  it('says that there is nothing to rest on yet, and works without the data', async () => {
    await openDiscover('/discover/about', { books: [], isDown: true });
    expect(await screen.findByText(/^Nothing yet: add books/)).toBeTruthy();
    expect(screen.getByText('Catalogue of books: not loaded yet')).toBeTruthy();
  });
});
