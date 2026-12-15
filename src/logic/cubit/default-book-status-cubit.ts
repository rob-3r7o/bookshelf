// Port of lib/logic/cubit/default_book_status_cubit.dart — the class inside is
// DefaultBooksFormatCubit (persisted under that name), despite the file name.
import { createStore, type StoreApi } from 'zustand/vanilla';
import { BookFormat, parseBookFormat } from '../../core/constants/enums/book-format';
import { isRecord, prefPersistence, type PrefOptions } from '../persist';

export interface DefaultBooksFormatState {
  bookFormat: BookFormat;
  setBookFormat(format: BookFormat): void;
}

export function createDefaultBooksFormatCubit(
  opts?: PrefOptions,
): StoreApi<DefaultBooksFormatState> {
  const persist = prefPersistence(
    'DefaultBooksFormatCubit',
    {
      fromJson: (json: unknown) =>
        isRecord(json) ? parseBookFormat(json.default_books_format) : null,
      toJson: (f: BookFormat) => ({ default_books_format: f }),
    },
    opts,
  );
  return createStore<DefaultBooksFormatState>((set) => ({
    bookFormat: persist.load() ?? BookFormat.paperback,
    setBookFormat(bookFormat) {
      set({ bookFormat });
      persist.save(bookFormat);
    },
  }));
}
