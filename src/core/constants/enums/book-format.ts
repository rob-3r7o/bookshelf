// Port of lib/core/constants/enums/book_format.dart
export const BookFormat = {
  paperback: 0,
  hardcover: 1,
  ebook: 2,
  audiobook: 3,
} as const;
export type BookFormat = (typeof BookFormat)[keyof typeof BookFormat];

export function parseBookFormat(value: unknown): BookFormat {
  switch (value) {
    case 1:
      return BookFormat.hardcover;
    case 2:
      return BookFormat.ebook;
    case 3:
      return BookFormat.audiobook;
    default:
      return BookFormat.paperback;
  }
}

/** `book_type` column / JSON value. */
export type BookType = 'paperback' | 'hardcover' | 'ebook' | 'audiobook';

export function bookFormatToBookType(format: BookFormat): BookType {
  switch (format) {
    case BookFormat.audiobook:
      return 'audiobook';
    case BookFormat.ebook:
      return 'ebook';
    case BookFormat.hardcover:
      return 'hardcover';
    default:
      return 'paperback';
  }
}

/** Unknown or missing `book_type` falls back to paperback, as in `Book.fromJSON`. */
export function bookTypeToBookFormat(type: unknown): BookFormat {
  switch (type) {
    case 'audiobook':
      return BookFormat.audiobook;
    case 'ebook':
      return BookFormat.ebook;
    case 'hardcover':
      return BookFormat.hardcover;
    default:
      return BookFormat.paperback;
  }
}
