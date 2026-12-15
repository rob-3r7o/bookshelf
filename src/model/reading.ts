// Port of lib/model/reading.dart
import { DartDateTime } from './dart-date-time';
import { ReadingTime } from './reading-time';

export class Reading {
  constructor(
    readonly startDate: DartDateTime | null = null,
    readonly finishDate: DartDateTime | null = null,
    readonly customReadingTime: ReadingTime | null = null,
  ) {}

  /**
   * `start|finish|ms`. Anything without exactly 3 parts gives an empty reading.
   * Invalid dates or numbers throw, as Dart's `DateTime.parse`/`int.parse` do.
   */
  static fromString(input: string): Reading {
    const parts = input.split('|');
    if (parts.length !== 3) return new Reading();
    const [start, finish, ms] = parts as [string, string, string];
    return new Reading(
      start !== '' ? DartDateTime.parse(start) : null,
      finish !== '' ? DartDateTime.parse(finish) : null,
      ms !== '' ? ReadingTime.fromMilliSeconds(parseDartInt(ms)) : null,
    );
  }

  /**
   * Dart `copyWith`, with TS semantics: `undefined` keeps a field, `null` clears it. (Dart's `??`
   * cannot clear; call sites ported from Dart must pass `undefined`, not `null`, to mean "keep".)
   */
  copyWith(changes: {
    startDate?: DartDateTime | null;
    finishDate?: DartDateTime | null;
    customReadingTime?: ReadingTime | null;
  }): Reading {
    return new Reading(
      changes.startDate === undefined ? this.startDate : changes.startDate,
      changes.finishDate === undefined ? this.finishDate : changes.finishDate,
      changes.customReadingTime === undefined ? this.customReadingTime : changes.customReadingTime,
    );
  }

  isEmpty(): boolean {
    return this.startDate === null && this.finishDate === null && this.customReadingTime === null;
  }

  toString(): string {
    const start = this.startDate?.toIso8601String() ?? '';
    const finish = this.finishDate?.toIso8601String() ?? '';
    const time = this.customReadingTime ? String(this.customReadingTime.milliSeconds) : '';
    return `${start}|${finish}|${time}`;
  }
}

/**
 * Dart `int.parse` for decimal input (optional sign, no surrounding spaces). Deviation: values
 * outside the safe-integer range throw instead of being rounded (see dartIntTryParse).
 */
export function parseDartInt(s: string): number {
  if (!/^[+-]?\d+$/.test(s)) throw new Error(`Invalid radix-10 number: ${s}`);
  const n = Number(s);
  if (!Number.isSafeInteger(n)) {
    throw new Error(`Number out of the exactly representable range: ${s}`);
  }
  return n;
}
