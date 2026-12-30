// The page of one shelf, /discover/shelf/:shelf: the charts as a numbered list with their country,
// the same filters as the page before it, and what a shelf without books says.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testCharts } from '../helpers/discover-data';
import { cardIn, openDiscover, titlesIn } from './helpers/discover';

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const books = () => screen.findByTestId('shelf-books');
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;

describe('the charts', () => {
  it('are a numbered list with the places, the country and the day', async () => {
    await openDiscover('/discover/shelf/charts');
    const list = await books();
    expect(list.tagName).toBe('OL');
    expect(heading()).toBe('Bestsellers');
    expect(screen.getByTestId('shelf-source').textContent).toBe(
      'Apple Books · Italy · December 25, 2026',
    );
    expect(titlesIn(list)).toEqual([
      'The Long Table',
      'Night Train North',
      'The Ninth Witness',
      'Paper Boats',
      'The Salt Crown',
      'One Pan, Every Day',
    ]);
    const card = cardIn(list, 'Night Train North');
    expect(card.textContent).toContain('No. 2 · up 39');
    expect(card.textContent).toContain('Crime and thrillers');
    expect(within(card).getByRole('button', { name: /^Not interested/ })).toBeTruthy();
    // The reader has it already.
    expect(
      within(cardIn(list, 'The Salt Crown')).getByRole('link', { name: /In your library/ }),
    ).toBeTruthy();
  });

  it('change with the country, which is remembered', async () => {
    const german = testCharts('de');
    german.books[0]!.title = 'Der lange Tisch';
    const { stores } = await openDiscover('/discover/shelf/charts', {
      files: { 'charts/de.json': german },
    });
    expect(titlesIn(await books())[0]).toBe('The Long Table');
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Country of the charts' }));
    const names = (await screen.findAllByRole('option')).map((option) => option.textContent);
    expect(names).toHaveLength(40);
    expect(names.shift()).toBe('All the world');
    expect(names).toEqual([...names].sort(new Intl.Collator('en').compare));
    fireEvent.click(screen.getByRole('option', { name: 'Germany' }));
    await waitFor(() =>
      expect(titlesIn(screen.getByTestId('shelf-books'))[0]).toBe('Der lange Tisch'),
    );
    expect(screen.getByTestId('shelf-source').textContent).toContain('Germany');
    expect(stores.discoverPrefs.getState().country).toBe('de');
  });

  it('of all the world can be chosen, and lead to the shop that has the book', async () => {
    const { stores } = await openDiscover('/discover/shelf/charts', {
      files: { 'charts/world.json': testCharts('world') },
    });
    await books();
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Country of the charts' }));
    fireEvent.click(await screen.findByRole('option', { name: 'All the world' }));
    await waitFor(() =>
      expect(screen.getByTestId('shelf-source').textContent).toContain('All the world'),
    );
    expect(stores.discoverPrefs.getState().country).toBe('world');
    fireEvent.click(
      within(cardIn(await books(), 'Paper Boats')).getByRole('link', { name: /Paper Boats/ }),
    );
    const elsewhere = await screen.findByTestId('elsewhere');
    expect(
      within(elsewhere)
        .getByRole('link', { name: /Apple Books/ })
        .getAttribute('href'),
    ).toBe('https://books.apple.com/fr/book/id9004');
  });

  it('of a country without any say so, and go on when they are there', async () => {
    const { site } = await openDiscover('/discover/shelf/charts', {
      files: { 'charts/it.json': undefined },
    });
    const missing = await screen.findByTestId('charts-failed');
    expect(missing.textContent).toContain('Italy');
    expect(screen.queryByTestId('discover-nothing')).toBeNull();
    site.files['charts/it.json'] = testCharts('it');
    fireEvent.click(within(missing).getByRole('button', { name: 'Try again' }));
    expect(titlesIn(await books())).toHaveLength(6);
  });
});

describe('the other shelves', () => {
  it('have their filters in the address, and take them back to Discover', async () => {
    const { address } = await openDiscover('/discover/shelf/foryou?genre=fantasy');
    const list = await books();
    expect(list.tagName).toBe('UL');
    expect(heading()).toBe('For you');
    expect(titlesIn(list)).toEqual([
      'Thornwood',
      'A Map of Quiet Rivers',
      'The Beekeeper’s Winter',
    ]);
    fireEvent.click(screen.getByRole('button', { name: 'Back' }));
    await waitFor(() => expect(address()).toBe('/discover?genre=fantasy'));
  });

  it('say when they are empty, and that nothing is wrong with the filters', async () => {
    await openDiscover('/discover/shelf/later');
    const nothing = await screen.findByTestId('discover-nothing');
    expect(nothing.textContent).toBe('There is nothing here right now.');
    expect(screen.getByRole('link', { name: 'Back to Discover' }).getAttribute('href')).toBe(
      '/discover',
    );
  });

  it('up and down go by a line of the grid, Home and End to its ends', async () => {
    await openDiscover('/discover/shelf/foryou');
    const links = within(await books()).getAllByRole('link');
    // Two in each line.
    links.forEach((link, i) => {
      const card = link.closest('li')!;
      Object.defineProperty(card, 'offsetTop', { value: Math.floor(i / 2) * 200 });
    });
    links[0]!.focus();
    fireEvent.keyDown(links[0]!, { key: 'ArrowDown' });
    expect(document.activeElement).toBe(links[2]);
    fireEvent.keyDown(links[2]!, { key: 'ArrowRight' });
    fireEvent.keyDown(links[3]!, { key: 'ArrowUp' });
    expect(document.activeElement).toBe(links[1]);
    fireEvent.keyDown(links[1]!, { key: 'End' });
    expect(document.activeElement).toBe(links.at(-1));
  });

  it('that do not exist are not found', async () => {
    await openDiscover('/discover/shelf/nonsense');
    expect(await screen.findByTestId('route-not-found')).toBeTruthy();
    expect(screen.queryByTestId('shelf-books')).toBeNull();
  });
});
