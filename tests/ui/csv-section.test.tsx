// @vitest-environment jsdom
// P5A-9 review: which file the summary is about, a job that starts while it is open, the shelf
// question's second read, and files too large to be read.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { MemoryRouter } from 'react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MAX_CSV_BYTES } from '../../src/core/helpers/backup/csv-import-common';
import { AppLibraryContext, AppStoresContext } from '../../src/ui/app-shell/app-stores';
import { CsvSection } from '../../src/ui/settings-screen/csv-section';
import { stubLibrary, stubStores } from './helpers/app-harness';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

function Screen() {
  const [reading, setReading] = useState(false);
  return <CsvSection reading={reading} onReading={setReading} />;
}

function show() {
  const lib = stubLibrary();
  const stores = stubStores(lib);
  render(
    <MemoryRouter>
      <AppLibraryContext.Provider value={lib}>
        <AppStoresContext.Provider value={stores}>
          <Screen />
        </AppStoresContext.Provider>
      </AppLibraryContext.Provider>
    </MemoryRouter>,
  );
  return stores;
}

const bytes = (text: string) => new TextEncoder().encode(text).buffer;
/** A picked file whose content arrives when `arrayBuffer` says. */
function file(name: string, arrayBuffer: () => Promise<ArrayBuffer>, size = 10) {
  const picked = new File([], name);
  Object.defineProperties(picked, {
    arrayBuffer: { value: arrayBuffer },
    size: { value: size },
  });
  return picked;
}
const pick = (format: string, picked: File) =>
  fireEvent.change(screen.getByTestId(`csv-input-${format}`), { target: { files: [picked] } });

const STORYGRAPH = 'Title,Read Status\nFirst,read\n';
const BOOKWYRM =
  'title,author_text,isbn_10,isbn_13,openlibrary_key,rating,review_content\nSecond,A,,,,,\n';
const GOODREADS = [
  'Title,Author,Additional Authors,ISBN,ISBN13,Publisher,My Rating,Number of Pages,' +
    'Year Published,My Review,Exclusive Shelf,Bookshelves,Date Read,Binding,Date Added',
  'Book,A,,,,,0,,,,on-hold,,,,',
].join('\n');

describe('the CSV section', () => {
  it('shows the second file picked while the first is still being read', async () => {
    show();
    let arrive!: (buffer: ArrayBuffer) => void;
    const late = new Promise<ArrayBuffer>((resolve) => (arrive = resolve));
    pick(
      'storygraph',
      file('first.csv', () => late),
    );
    pick(
      'bookwyrm',
      file('second.csv', () => Promise.resolve(bytes(BOOKWYRM))),
    );
    const dialog = await screen.findByRole('dialog', { name: 'Import summary' });
    expect(dialog.textContent).toContain('second.csv');
    await act(async () => {
      arrive(bytes(STORYGRAPH));
      await new Promise((resolve) => setTimeout(resolve, 100));
    });
    expect(screen.getAllByRole('dialog')).toHaveLength(1);
    expect(screen.getByRole('dialog').textContent).toContain('second.csv');
    expect(screen.getByRole('dialog').textContent).not.toContain('first.csv');
    expect(screen.queryByTestId('job-progress')).toBeNull();
  });

  it('holds the import while a job that started meanwhile runs, and says which', async () => {
    const stores = show();
    const importBooks = vi.spyOn(stores.jobs.getState(), 'importBooks');
    pick(
      'storygraph',
      file('a.csv', () => Promise.resolve(bytes(STORYGRAPH))),
    );
    await screen.findByRole('dialog', { name: 'Import summary' });
    const button = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Import' });
    expect(button().disabled).toBe(false);
    act(() => stores.jobs.setState({ job: { kind: 'restore' } }));
    expect(button().disabled).toBe(true);
    expect(screen.getByRole('dialog').textContent).toContain('Restoring. Keep this page open.');
    fireEvent.click(button());
    expect(importBooks).not.toHaveBeenCalled();
    act(() => stores.jobs.setState({ job: null }));
    expect(button().disabled).toBe(false);
  });

  it('shows progress while a picked shelf is applied, and reports a failure of it', async () => {
    show();
    const buffer = bytes(GOODREADS);
    pick(
      'goodreads',
      file('shelves.csv', () => Promise.resolve(buffer)),
    );
    const shelf = await screen.findByRole('button', { name: 'on-hold' });
    new Uint8Array(buffer)[0] = 0xff; // no longer text: the second read fails
    fireEvent.click(shelf);
    expect(screen.getByRole('dialog').textContent).toContain('Reading the file…');
    const error = await screen.findByTestId('csv-error');
    expect(error.textContent).toContain('shelves.csv');
    expect(error.textContent).toContain('not a text file in UTF-8');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(screen.queryByTestId('job-progress')).toBeNull();
  });

  it('refuses a file over 100 MB without reading it', async () => {
    show();
    const read = vi.fn(() => Promise.resolve(bytes(STORYGRAPH)));
    pick('storygraph', file('huge.csv', read, MAX_CSV_BYTES + 1));
    const error = await screen.findByTestId('csv-error');
    expect(error.textContent).toContain('huge.csv');
    expect(error.textContent).toContain('This file is larger than 100 MB');
    expect(read).not.toHaveBeenCalled();
    expect(screen.queryByRole('dialog')).toBeNull();
  });
});
