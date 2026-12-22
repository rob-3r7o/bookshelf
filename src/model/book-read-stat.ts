// Port of lib/model/book_read_stat.dart
import type { BookFormat } from '../core/constants/enums/enums';

/** Twelve calendar-month bins. The `all` bins combine every represented finish year. */
export interface BookReadStat {
  readonly all: readonly number[];
  readonly byFormat: Readonly<Record<BookFormat, readonly number[]>>;
}
