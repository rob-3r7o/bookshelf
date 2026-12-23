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
      // Only the four enum values are accepted (contract 5); Dart's parser defaults silently.
      fromJson: (json: unknown) => {
        if (!isRecord(json)) return null;
        const v = json.default_books_format;
        return typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 3
          ? parseBookFormat(v)
          : null;
      },
      toJson: (f: BookFormat) => ({ default_books_format: f }),
    },
    opts,
  );
  const store = createStore<DefaultBooksFormatState>((set) => ({
    bookFormat: persist.load() ?? BookFormat.paperback,
    setBookFormat(bookFormat) {
      set({ bookFormat });
      persist.save(bookFormat);
    },
  }));
  persist.backUp(
    () => store.getState().bookFormat,
    (bookFormat) => store.setState({ bookFormat }),
  );
  return store;
}
