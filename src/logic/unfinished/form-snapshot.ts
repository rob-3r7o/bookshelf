// The snapshot of an unfinished book form (plans/phase-11.md decision 8): what is written of it, and
// how it is read back. What was stored is checked like anything from outside: it can come from
// another version of the app, and what does not fit is no snapshot. No Dart counterpart.
import { Book, normalizeSeries } from '../../model/book';
import { Reading } from '../../model/reading';
import type { FormRecord, StoredForm } from '../../resources/form-storage';
import type { CoverAction } from '../../resources/repository';

/** To be raised when a snapshot of before would be misunderstood. */
export const FORM_FORMAT = 1;
/** Older ones are not offered any more. */
export const FORM_LIFETIME_MS = 24 * 60 * 60 * 1000;

export type FormMode = FormRecord['mode'];
export type FormTexts = FormRecord['texts'];

/** A form to be continued. */
export interface UnfinishedForm {
  token: string;
  openedAt: number;
  mode: FormMode;
  /** The book in the form's address: the one being edited, or the one the copy is of. */
  bookId: number | null;
  baseRev: number | null;
  book: Book;
  texts: FormTexts;
  coverAction: CoverAction;
  /** The edited book was deleted meanwhile, so this has become a new one. */
  wasDeleted?: boolean;
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null;
const isWhole = (value: unknown): value is number => Number.isSafeInteger(value);

/** `Book.fromJSON` tidies up what is only half typed: empty readings, their order, spaces. */
function draftFrom(json: Record<string, unknown>): Book {
  const { readings, bs_series: series } = json;
  if (typeof readings !== 'string') throw new Error('No readings');
  return Book.fromJSON({ ...json, readings: '' }).copyWith({
    readings: readings === '' ? [] : readings.split(';').map((r) => Reading.fromString(r)),
    series: typeof series === 'string' ? series : null,
  });
}

function coverFrom({ form, cover }: { form: FormRecord; cover: unknown }): CoverAction | null {
  if (form.cover.kind === 'keep' || form.cover.kind === 'remove') return { kind: form.cover.kind };
  const fits =
    form.cover.kind === 'set' &&
    isObject(cover) &&
    cover.token === form.token &&
    cover.key === form.cover.key &&
    cover.bytes instanceof Uint8Array &&
    cover.bytes.length > 0;
  return fits ? { kind: 'set', bytes: cover.bytes as Uint8Array } : null;
}

/** The snapshot that was stored; null when it is none, or one of another format. */
export function readSnapshot(
  stored: StoredForm,
): { form: UnfinishedForm; savedAt: number; library: string } | null {
  try {
    if (!isObject(stored.form) || stored.form.format !== FORM_FORMAT) return null;
    const record = stored.form as unknown as FormRecord;
    const { token, openedAt, savedAt, library, mode, bookId, baseRev, texts } = record;
    if (typeof token !== 'string' || typeof library !== 'string') return null;
    if (!Number.isFinite(openedAt) || !Number.isFinite(savedAt)) return null;
    if (mode !== 'new' && mode !== 'edit' && mode !== 'duplicate') return null;
    const isEdit = mode === 'edit';
    if (mode === 'new' ? bookId !== null : !isWhole(bookId) || bookId < 1) return null;
    if (isEdit ? !isWhole(baseRev) : baseRev !== null) return null;
    const { tag, pages, year, seriesNumber } = texts;
    if ([tag, pages, year, seriesNumber].some((text) => typeof text !== 'string')) return null;

    const book = draftFrom(record.book as unknown as Record<string, unknown>);
    if (record.book.status !== book.status) return null;
    // A new book has no id, but knows by which `uuid` it will be found once it is saved.
    if (isEdit ? book.id !== bookId : book.id !== null || book.uuid === null) return null;
    const coverAction = coverFrom({ form: record, cover: stored.cover });
    if (coverAction === null) return null;
    const hasCover = coverAction.kind === 'keep' ? isEdit && book.hasCover : undefined;
    if (book.hasCover !== (hasCover ?? coverAction.kind === 'set')) return null;
    return {
      form: {
        token,
        openedAt,
        mode,
        bookId,
        baseRev,
        book,
        texts: { tag, pages, year, seriesNumber },
        coverAction,
      },
      savedAt,
      library,
    };
  } catch (error) {
    console.warn('The unfinished book could not be read', error);
    return null;
  }
}

/** The series without spaces around it; no number without a series. */
export function withCleanSeries(book: Book): Book {
  const series = book.series === null ? null : normalizeSeries(book.series);
  return book.copyWith({ series, seriesNumber: series === null ? null : book.seriesNumber });
}

/** Whether the stored book is what saving this draft makes of it (the time of saving aside). */
export function isSavedAs(draft: Book, stored: Book): boolean {
  const text = (book: Book) => JSON.stringify({ ...book.toJSON(), date_modified: null });
  return text(Book.fromJSON({ ...withCleanSeries(draft).toJSON() })) === text(stored);
}
