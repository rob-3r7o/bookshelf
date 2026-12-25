// @vitest-environment jsdom
// P5A-9: every CSV error and skipped-row code has a translated text, what a chosen file gives
// before anything is written, the two questions of an import and its report.
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { CsvImportError, type SkippedRow } from '../../src/core/helpers/backup/csv-import-common';
import { decodeCsv, encodeCsv } from '../../src/core/helpers/csv/csv';
import { en } from '../../src/core/i18n/en';
import { csvErrorText, skippedRowText } from '../../src/ui/settings-screen/csv-errors';
import {
  CsvImportDialogs,
  type PendingImport,
} from '../../src/ui/settings-screen/csv-import-dialogs';
import { importSteps, readCsv, type CsvFormat } from '../../src/ui/settings-screen/csv-read';
import { ImportDone } from '../../src/ui/settings-screen/csv-result';
import { runInSlices } from '../../src/core/helpers/in-slices';

afterEach(cleanup);

/** `Record`s, so that a new code does not compile until it has a row. */
const FILE_TEXTS: Record<CsvImportError['code'], string> = {
  'not-text': en.bookshelf_csv_error_not_text,
  empty: en.bookshelf_csv_error_empty,
  'wrong-format': en.csv_not_valid,
  'short-row': 'Row 7 is incomplete. Nothing was imported.',
  'unclosed-quote': 'A quote opened in row 7 is never closed. Nothing was imported.',
  'too-large': 'This file is larger than 7 MB, which is too large to import. Nothing was imported.',
};
const ROW_TEXTS: Record<SkippedRow['code'], string> = {
  'missing-column': 'Row 3: the column "Title" is missing.',
  'missing-value': 'Row 3: there is no value for "Title".',
  unreadable: 'Row 3: could not be read.',
  separator: 'Row 3: the text contains "@@@@@", which a backup cannot store.',
};

describe('CSV error texts', () => {
  it.each(Object.entries(FILE_TEXTS))('%s', (code, text) => {
    const params = [7];
    const error = new CsvImportError(code as CsvImportError['code'], 'English for logs', params);
    expect(csvErrorText(error)).toBe(text);
  });

  it.each(Object.entries(ROW_TEXTS))('row %s', (code, text) => {
    const row = { row: 3, code: code as SkippedRow['code'], reason: 'secret', column: 'Title' };
    expect(skippedRowText(row)).toBe(text);
    expect(skippedRowText({ ...row, title: 'A {}\nbook' })).toBe(`${text} Title: A {} book`);
  });

  it('names the row of a file refused as incomplete', () => {
    const error = new CsvImportError('short-row', 'log', [7, 'Dune']);
    expect(csvErrorText(error)).toBe('Row 7 is incomplete. Nothing was imported. Title: Dune');
  });

  it('has a generic text for anything else', () => {
    expect(csvErrorText(new Error('secret'))).toBe(en.bookshelf_error_generic);
  });
});

const fixture = (name: string) =>
  new Uint8Array(readFileSync(join('tests', 'fixtures', 'csv', name)));
const FILES: Record<CsvFormat, string> = {
  openreads: 'openreads-full.csv',
  goodreads: 'goodreads-synthetic.csv',
  bookwyrm: 'bookwyrm-synthetic.csv',
  storygraph: 'storygraph_2026.csv',
};
const text = (s: string) => new TextEncoder().encode(s);

describe('readCsv', () => {
  const formats = Object.keys(FILES) as CsvFormat[];
  const pairs = formats.flatMap((format) =>
    formats.filter((other) => other !== format).map((other) => [format, other] as const),
  );

  it.each(pairs)('the %s import refuses a %s file', (format, other) => {
    expect(pairs).toHaveLength(12);
    expect(() => readCsv(format, fixture(FILES[other]))).toThrow(
      expect.objectContaining({ code: 'wrong-format' }) as Error,
    );
  });

  const headerOf = (format: CsvFormat) =>
    readFileSync(join('tests', 'fixtures', 'csv', FILES[format]), 'utf8').split('\n')[0]!;
  const coded = (code: CsvImportError['code']) => expect.objectContaining({ code }) as Error;

  it.each(formats)('says that a %s file without books holds none', (format) => {
    for (const file of ['', '\r\n\r\n', headerOf(format), `${headerOf(format)}\n,,,\n`])
      expect(() => readCsv(format, text(file))).toThrow(coded('empty'));
    expect(csvErrorText(new CsvImportError('empty', 'log'))).toContain('contains no books');
  });

  it.each(pairs)('a header of a %s file only: the other kind is refused', (format, other) => {
    expect(() => readCsv(format, text(headerOf(other)))).toThrow(coded('wrong-format'));
  });

  it.each(formats)('reads a long %s file in slices, one book at a time', (format) => {
    const [header, row] = decodeCsv(
      readFileSync(join('tests', 'fixtures', 'csv', FILES[format]), 'utf8'),
    ) as [string[], string[]];
    // The fixture for Openreads, whose first book spans two lines.
    const file =
      format === 'openreads'
        ? readFileSync(join('tests', 'fixtures', 'csv', FILES[format]), 'utf8')
        : encodeCsv([header, row, row, row]);
    const steps = importSteps(format, text(file), null, []);
    let yields = 0;
    let step = steps.next();
    for (; !step.done; step = steps.next()) yields++;
    // At least once per row to read it and once to compare it.
    expect(yields).toBeGreaterThanOrEqual(step.value.books.length * 2);
  });

  it('a file that is no text is refused', () => {
    for (const format of formats)
      expect(() => readCsv(format, new Uint8Array([0xff, 0xfe, 0x00]))).toThrow(coded('not-text'));
  });

  const goodreads = (shelves: string[]) =>
    text(
      [
        'Title,Author,Additional Authors,ISBN,ISBN13,Publisher,My Rating,Number of Pages,' +
          'Year Published,My Review,Exclusive Shelf,Bookshelves,Date Read,Binding,Date Added',
        ...shelves.map((s, i) => `Book ${i},A,,,,,0,,,,${s},,,,`),
      ].join('\n'),
    );

  it('asks about shelves it does not know, and not about one without a name', () => {
    expect(readCsv('goodreads', goodreads(['on-hold', '', 'paused', 'read'])).shelves).toEqual([
      'on-hold',
      'paused',
    ]);
    expect(readCsv('goodreads', goodreads(['', 'read'])).shelves).toEqual([]);
    expect(readCsv('goodreads', goodreads(['did-not-finish', 'read'])).shelves).toEqual([]);
  });

  it('reads again with the chosen shelf', () => {
    const read = readCsv('goodreads', goodreads(['on-hold', 'paused']), 'paused');
    expect(read.books.map((b) => b.status)).toEqual([0, 3]);
    expect(read.shelves).toEqual([]);
    expect(read.notFinishedShelf).toBe('paused');
  });

  it('compares with the library while it reads', async () => {
    const library = [{ title: 'Half a Garden', author: 'Tomas Quill', isbn: null }];
    const read = await runInSlices(
      importSteps('openreads', fixture(FILES.openreads), null, library),
    );
    expect(read.present.map((b) => b.title)).toEqual(['Half a Garden']);
  });
});

describe('the import dialogs', () => {
  const read = readCsv('openreads', fixture(FILES.openreads));
  const garden = read.books.filter((b) => b.title === 'Half a Garden');
  const pending: PendingImport = {
    ...read,
    id: 1,
    format: 'openreads',
    name: 'mine.csv',
    bytes: new Uint8Array(),
    library: [],
    present: garden,
  };

  function show(over: Partial<PendingImport> = {}, blocked: null | 'bookshelf_restoring' = null) {
    const calls = { onShelf: vi.fn(), onCancel: vi.fn(), onConfirm: vi.fn() };
    render(
      <CsvImportDialogs
        pending={{ ...pending, ...over }}
        open
        blocked={blocked}
        choosing={false}
        onClosed={() => {}}
        {...calls}
      />,
    );
    return calls;
  }
  const importButton = () => screen.getByRole<HTMLButtonElement>('button', { name: 'Import' });

  it('names the file, counts, lists what is here and skips it unless switched off', () => {
    const calls = show({ skipped: [{ row: 9, code: 'unreadable', reason: 'secret' }] });
    const dialog = screen.getByRole('dialog', { name: 'Import summary' });
    for (const line of [
      'mine.csv',
      `Books found: ${read.books.length}`,
      'Rows that cannot be imported: 1',
      'Row 9: could not be read.',
      'Books that seem to be in your library already: 1',
      'Half a Garden',
    ])
      expect(dialog.textContent).toContain(line);
    expect(dialog.textContent).not.toContain('secret');
    fireEvent.click(importButton());
    expect(calls.onConfirm).toHaveBeenLastCalledWith(true);
    fireEvent.click(screen.getByRole('switch', { name: 'Skip books already in the library' }));
    fireEvent.click(importButton());
    expect(calls.onConfirm).toHaveBeenLastCalledWith(false);
  });

  const description = () =>
    screen
      .getByRole('dialog')
      .getAttribute('aria-describedby')!
      .split(' ')
      .map((id) => document.getElementById(id)?.textContent ?? '')
      .join('|');

  it('is described by the file name and the counts, not by the lists', () => {
    show({ skipped: [{ row: 9, code: 'unreadable', reason: 'secret' }] });
    expect(description()).toContain('mine.csv');
    expect(description()).toContain(`Books found: ${read.books.length}`);
    expect(description()).toContain('Rows that cannot be imported: 1');
    expect(description()).toContain('Books that seem to be in your library already: 1');
    expect(description()).not.toContain('Row 9');
    expect(description()).not.toContain('Half a Garden');
  });

  it('counts the books to import that the file marks as deleted', () => {
    expect(read.books.filter((b) => b.deleted).map((b) => b.title)).toEqual(['Half a Garden']);
    show();
    const line = () => screen.getByRole('dialog').textContent;
    // It is here already and is left out: nothing goes to the trash.
    expect(line()).not.toContain('go to the trash');
    fireEvent.click(screen.getByRole('switch', { name: 'Skip books already in the library' }));
    expect(line()).toContain('Marked as deleted in the file; they go to the trash: 1');
  });

  it('for Goodreads, names the shelf read as not finished, or says there is none', () => {
    show({ format: 'goodreads', notFinishedShelf: 'on-hold' });
    expect(screen.getByRole('dialog').textContent).toContain(
      'Books on the shelf "on-hold" are imported as not finished.',
    );
    cleanup();
    show({ format: 'goodreads', notFinishedShelf: null });
    expect(screen.getByRole('dialog').textContent).toContain(
      'No shelf was chosen as not finished.',
    );
    cleanup();
    show();
    expect(screen.getByRole('dialog').textContent).not.toContain('not finished');
  });

  it('after the shelf question, the second click of a double click does not import', () => {
    const calls = show({ askedShelf: true });
    fireEvent.click(importButton(), { detail: 2 });
    expect(calls.onConfirm).not.toHaveBeenCalled();
    fireEvent.click(importButton(), { detail: 1 });
    expect(calls.onConfirm).toHaveBeenCalledOnce();
  });

  it('waits for a job that started meanwhile, and says why', () => {
    show({}, 'bookshelf_restoring');
    expect(importButton().disabled).toBe(true);
    expect(screen.getByRole('status').textContent).toBe(en.bookshelf_restoring);
  });

  it('asks for the shelf first; dismissing it picks none', () => {
    const calls = show({ shelves: ['on-hold', 'paused'] });
    expect(screen.queryByRole('button', { name: 'Import' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'paused' }));
    expect(calls.onShelf).toHaveBeenLastCalledWith('paused');
    fireEvent.click(screen.getByRole('button', { name: 'None of these' }));
    expect(calls.onShelf).toHaveBeenLastCalledWith(null);
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    expect(calls.onShelf).toHaveBeenLastCalledWith(null);
    expect(calls.onCancel).not.toHaveBeenCalled();
    expect(screen.getAllByRole('listitem').map((i) => i.textContent)).toEqual([
      'on-hold',
      'paused',
    ]);
  });
});

describe('a closed import dialog', () => {
  it('says so once it is gone, so that the file can be let go', async () => {
    const onClosed = vi.fn();
    const book = { ...readCsv('openreads', fixture(FILES.openreads)), id: 1 };
    const dialog = (open: boolean) => (
      <CsvImportDialogs
        pending={{
          ...book,
          format: 'openreads',
          name: 'a',
          bytes: new Uint8Array(),
          library: [],
          present: [],
        }}
        open={open}
        blocked={null}
        choosing={false}
        onShelf={() => {}}
        onCancel={() => {}}
        onConfirm={() => {}}
        onClosed={onClosed}
      />
    );
    const { rerender } = render(dialog(true));
    expect(onClosed).not.toHaveBeenCalled();
    rerender(dialog(false));
    await waitFor(() => expect(onClosed).toHaveBeenCalledOnce());
  });
});

describe('the import report', () => {
  function show(ids: number[], trashed: number) {
    render(
      <ImportDone
        report={{ status: 'done', kind: 'csv-import', ids, present: 0, trashed, skipped: [] }}
        busy={false}
        onCovers={() => {}}
        onNoCovers={() => {}}
        onUndo={null}
        undoWaits={false}
        onClose={() => {}}
      />,
    );
    return screen.getByTestId('import-report').textContent;
  }

  it('does not count books in the trash as added', () => {
    const text = show([1, 2, 3], 2);
    expect(text).toContain('Books added: 1');
    expect(text).toContain('Marked as deleted in the file; they go to the trash: 2');
    expect(screen.getByRole('button', { name: 'Yes' })).toBeDefined();
  });

  it('asks for no covers when every book went to the trash', () => {
    expect(show([1], 1)).toContain('Books added: 0');
    expect(screen.queryByRole('button', { name: 'Yes' })).toBeNull();
  });
});
