// Port of lib/core/constants/enums/book_status.dart
export const BookStatus = {
  read: 0,
  inProgress: 1,
  forLater: 2,
  unfinished: 3,
} as const;
export type BookStatus = (typeof BookStatus)[keyof typeof BookStatus];

/** Unknown values fall back to `read`, as in Dart. */
export function parseBookStatus(value: unknown): BookStatus {
  switch (value) {
    case 1:
      return BookStatus.inProgress;
    case 2:
      return BookStatus.forLater;
    case 3:
      return BookStatus.unfinished;
    default:
      return BookStatus.read;
  }
}
