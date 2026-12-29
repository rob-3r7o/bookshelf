// The page of a suggested book, /discover/book/:key: what is known of it, its description as it
// arrives, what can be done, the library's own copy, and an address that nothing knows.
import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testCharts } from '../helpers/discover-data';
import { FANTASY_READER, openDiscover, own, titlesIn } from './helpers/discover';
import { BookStatus } from './helpers/books';

beforeEach(() => {
  vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const page = () => screen.findByTestId('suggested-book');
const heading = () => screen.getByRole('heading', { level: 1 }).textContent;
const link = (name: string | RegExp) => screen.getByRole<HTMLAnchorElement>('link', { name });
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const workUrl = (work: number) => `https://openlibrary.org/works/OL${work}W.json`;

describe('what it says', () => {
  it('is what is known of the book, why it is suggested, and what its readers liked', async () => {
    await openDiscover('/discover/book/OL4W');
    const text = (await page()).textContent;
    expect(heading()).toBe('Thornwood');
    expect(text).toContain('Edwin Marsh');
    expect(screen.getByTestId('suggestion-facts').textContent).toBe(
      '2019 · 380 pages · Fantasy, Young adult',
    );
    expect(screen.getByTestId('reason').textContent).toBe('Because you liked The Salt Crown');
    const similar = screen.getByRole('region', { name: 'Its readers also liked' });
    expect(titlesIn(similar).slice(0, 2)).toEqual(['The Salt Crown', 'A Map of Quiet Rivers']);
    expect(link('See it on Open Library')).toMatchObject({
      href: 'https://openlibrary.org/works/OL4W',
      target: '_blank',
      rel: 'noopener noreferrer',
    });
    expect(link('Choose edition').getAttribute('href')).toContain('OL4W');
  });

  it('is its place and the day of the e-book, for a book that only the chart knows', async () => {
    await openDiscover('/discover/book/9004');
    const text = (await page()).textContent;
    expect(heading()).toBe('Paper Boats');
    expect(screen.getByTestId('chart-place').textContent).toBe(
      'No. 4 in the Apple Books chart: Italy, December 25, 2026',
    );
    expect(text).toContain('E-book released: November 10, 2026');
    expect(link('See it on Apple Books').href).toMatch(
      /^https:\/\/books\.apple\.com\/it\/book\/id9004/,
    );
    expect(screen.queryByRole('link', { name: 'See it on Open Library' })).toBeNull();
    expect(screen.queryByRole('link', { name: 'Choose edition' })).toBeNull();
  });

  it('is kind when nothing knows the book, and leads back', async () => {
    await openDiscover('/discover/book/OL999W');
    const unknown = await screen.findByTestId('suggestion-unknown');
    expect(within(unknown).getByRole('heading').textContent).toBe('This book is not here any more');
    expect(within(unknown).getByRole('link').getAttribute('href')).toBe('/discover');
  });

  it('is not that the book is gone, while its chart could not be loaded', async () => {
    const { site } = await openDiscover('/discover/book/9004', {
      files: { 'charts/it.json': undefined },
    });
    await screen.findByTestId('discover-failed');
    expect(screen.queryByTestId('suggestion-unknown')).toBeNull();
    site.files['charts/it.json'] = testCharts('it');
    fireEvent.click(button('Try again'));
    await page();
    expect(heading()).toBe('Paper Boats');
  });
});

describe('the description', () => {
  it('comes from Open Library and says so', async () => {
    const { site } = await openDiscover('/discover/book/OL5W', {
      others: { [workUrl(5)]: { description: { value: 'A river that nobody has drawn.' } } },
    });
    await page();
    expect((await screen.findByTestId('description-text')).textContent).toBe(
      'A river that nobody has drawn.',
    );
    expect(screen.getByTestId('description').textContent).toContain('Source: Open Library');
    expect(site.asked.filter((url) => url === workUrl(5))).toHaveLength(1);
  });

  it('that a book does not have leaves no heading behind', async () => {
    await openDiscover('/discover/book/OL6W', { others: { [workUrl(6)]: { title: 'x' } } });
    await page();
    await waitFor(() => expect(screen.queryByTestId('description')).toBeNull());
  });

  it('that could not be loaded can be asked for again', async () => {
    const { site } = await openDiscover('/discover/book/OL3W', {
      others: { [workUrl(3)]: new Error('Something is wrong there') },
    });
    await page();
    const section = await screen.findByTestId('description');
    await within(section).findByText('The description could not be loaded.');
    site.others[workUrl(3)] = { description: 'The last light on the coast.' };
    fireEvent.click(within(section).getByRole('button', { name: 'Try again' }));
    expect((await screen.findByTestId('description-text')).textContent).toBe(
      'The last light on the coast.',
    );
  });

  it('goes into the library with a book that is saved for later', async () => {
    const text = 'Two sisters and one wood.';
    const { repo } = await openDiscover('/discover/book/OL4W', {
      others: { [workUrl(4)]: { description: text } },
    });
    await screen.findByTestId('description-text');
    const shown = screen.getByTestId('description').textContent;
    expect(shown).toContain('Source: Open Library');
    fireEvent.click(button(/^For later: Thornwood/));
    await screen.findByTestId('own-copy');
    expect((await repo.getAllBooks()).map(({ description }) => description)).toEqual([null, text]);
    // What somebody may be reading stays as it is, its source too.
    expect(screen.getByTestId('description').textContent).toBe(shown);
  });
});

describe('what can be done', () => {
  it('leads to the filled form for a book that was read, or is being read', async () => {
    await openDiscover('/discover/book/OL2W');
    await page();
    for (const [name, status] of [
      ["I've read it", 'read'],
      ['Reading it now', 'in-progress'],
    ] as const) {
      const { pathname, searchParams } = new URL(link(name).href);
      expect(pathname).toBe('/book/new');
      expect(Object.fromEntries(searchParams)).toMatchObject({
        status,
        title: 'The Glass Harbour',
        author: 'Mira Holloway',
        series: 'The Salt Crown',
        number: '2',
      });
    }
  });

  it('“For later” makes place for the library’s copy, and Undo for the choices; the focus goes along', async () => {
    const { repo } = await openDiscover('/discover/book/OL4W');
    await page();
    const later = button(/^For later: Thornwood/);
    later.focus();
    fireEvent.click(later);
    const copy = await screen.findByTestId('own-copy');
    expect(copy.textContent).toContain('In your library · For later');
    const open = within(copy).getByRole('link', { name: 'Open the book in your library' });
    expect(open.getAttribute('href')).toBe('/book/2');
    expect(document.activeElement).toBe(open);
    expect(screen.queryByTestId('suggestion-choices')).toBeNull();

    const undo = await screen.findByRole('button', { name: 'Undo' });
    undo.focus();
    fireEvent.click(undo);
    await screen.findByTestId('suggestion-choices');
    expect(await repo.getAllBooks()).toHaveLength(1);
    await waitFor(() => expect(document.activeElement).toBe(button(/^For later: Thornwood/)));
  });

  it('“Not interested” stays on the page, says so, and can be taken back there', async () => {
    const { stores } = await openDiscover('/discover/book/OL4W');
    await page();
    const no = button('Not interested');
    no.focus();
    fireEvent.click(no);
    expect(screen.getByTestId('suggestion-hidden').textContent).toContain('does not interest you');
    expect(stores.discoverPrefs.getState().hidden.map(({ title }) => title)).toEqual(['Thornwood']);
    const again = button('Suggest it again');
    expect(document.activeElement).toBe(again);
    fireEvent.click(again);
    expect(screen.queryByTestId('suggestion-hidden')).toBeNull();
    expect(stores.discoverPrefs.getState().hidden).toEqual([]);

    // Undo goes away with its message: the focus goes back to the button.
    fireEvent.click(button('Not interested'));
    const undo = await screen.findByRole('button', { name: 'Undo' });
    undo.focus();
    fireEvent.click(undo);
    expect(screen.queryByTestId('suggestion-hidden')).toBeNull();
    expect(document.activeElement).toBe(button('Not interested'));
  });
});

describe('a book of the library', () => {
  it('has its list, its rating and the way to it in place of the choices', async () => {
    await openDiscover('/discover/book/OL1W');
    const copy = await screen.findByTestId('own-copy');
    expect(copy.textContent).toContain('In your library · Finished');
    expect(within(copy).getByRole('img', { name: '5.0 out of 5' })).toBeTruthy();
    expect(within(copy).getByRole('link').getAttribute('href')).toBe('/book/1');
    expect(screen.queryByTestId('suggestion-choices')).toBeNull();
    expect(screen.queryByTestId('reason')).toBeNull();
  });

  it('is found by its own number, without another address', async () => {
    const { address } = await openDiscover('/discover/book/own-2', {
      books: [...FANTASY_READER, own(21, { status: BookStatus.inProgress })],
    });
    await screen.findByTestId('own-copy');
    expect(heading()).toBe('How Stars Are Counted');
    expect(address()).toBe('/discover/book/own-2');
    expect(titlesIn(screen.getByTestId('similar'))).toEqual(
      expect.arrayContaining(['The Patient Ocean', 'Small Machines']),
    );
  });

  it('has the description that the library has, and nobody is asked for one', async () => {
    const { site } = await openDiscover('/discover/book/own-1', {
      books: [own(1, { rating: 50, description: 'What I wrote about it.' })],
    });
    await screen.findByTestId('own-copy');
    expect(screen.getByTestId('description-text').textContent).toBe('What I wrote about it.');
    expect(screen.getByTestId('description').textContent).not.toContain('Source');
    await screen.findByTestId('similar');
    expect(site.asked.filter((url) => !url.includes('/v1/'))).toEqual([]);
  });

  it('without a cover and a description has none, and nobody is asked for them', async () => {
    const { site } = await openDiscover('/discover/book/OL1W', {
      books: [own(1, { rating: 50 })],
      others: { [workUrl(1)]: { description: 'Not from the library.' } },
    });
    await screen.findByTestId('own-copy');
    const similar = await screen.findByTestId('similar');
    expect(screen.queryByTestId('description')).toBeNull();
    expect(screen.queryByTestId('cover-backdrop')).toBeNull();
    expect(site.asked.filter((url) => !url.includes('/v1/'))).toEqual([]);
    const pictures = [...document.querySelectorAll('[data-testid="suggested-book"] img')];
    expect(pictures.filter((img) => !similar.contains(img))).toEqual([]);
  });

  it('is found also when the catalogue does not know it', async () => {
    await openDiscover('/discover/book/own-1', {
      books: [{ title: 'A Diary of My Own', author: 'Nobody Known' }],
    });
    await screen.findByTestId('own-copy');
    expect(heading()).toBe('A Diary of My Own');
    expect(screen.queryByTestId('elsewhere')).toBeNull();
    expect(screen.queryByTestId('description')).toBeNull();
  });
});
