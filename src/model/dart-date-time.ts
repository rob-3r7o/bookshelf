/**
 * A port of the parts of Dart's `DateTime` that Openreads relies on for persistence.
 *
 * JavaScript `Date` keeps milliseconds only, while Dart keeps microseconds and writes them in
 * `toIso8601String()` (e.g. `2026-01-22T11:53:02.537254`). To round-trip backups exactly we keep
 * the wall-clock fields as Dart does: a value is either local (no suffix) or UTC (`Z`).
 */

// Same grammar as Dart's DateTime.parse (sdk/lib/core/date_time.dart, _parseFormat).
const PARSE_FORMAT =
  /^([+-]?\d{4,6})-?(\d\d)-?(\d\d)(?:[ T](\d\d)(?::?(\d\d)(?::?(\d\d)(?:[.,](\d+))?)?)?( ?[zZ]| ?([-+])(\d\d)(?::?(\d\d))?)?)?$/;

interface Fields {
  year: number;
  month: number;
  day: number;
  hour: number;
  minute: number;
  second: number;
  ms: number;
  micro: number;
}

export class DartDateTime {
  /**
   * Wall-clock fields as written (local) or in UTC. Keeping the fields, not an epoch, makes
   * `parse(s).toIso8601String() === s` hold in every time zone, even for local times that fall
   * in a DST gap (e.g. midnight in Chile), which a JS Date would shift by an hour.
   *
   * Intentional deviation: Dart resolves such a non-existent local time to an instant and
   * would print it shifted. Openreads only writes times that existed on the phone, so this
   * only matters when the browser's time zone differs from the phone's; keeping the string
   * unchanged is what makes backups round-trip byte for byte.
   */
  private constructor(
    private readonly f: Fields,
    readonly isUtc: boolean,
  ) {}

  /** Dart `DateTime.now()` (local, millisecond precision in browsers). */
  static now(clock: () => number = Date.now): DartDateTime {
    return DartDateTime.fromEpochMs(clock(), false);
  }

  /** Dart `DateTime(year, [month, day, hour, minute, second, millisecond, microsecond])`. */
  static local(
    year: number,
    month = 1,
    day = 1,
    hour = 0,
    minute = 0,
    second = 0,
    millisecond = 0,
    microsecond = 0,
  ): DartDateTime {
    return DartDateTime.fromComponents(
      { year, month, day, hour, minute, second, ms: millisecond, micro: microsecond },
      false,
    );
  }

  /** Dart `DateTime.utc(...)`. */
  static utc(
    year: number,
    month = 1,
    day = 1,
    hour = 0,
    minute = 0,
    second = 0,
    millisecond = 0,
    microsecond = 0,
  ): DartDateTime {
    return DartDateTime.fromComponents(
      { year, month, day, hour, minute, second, ms: millisecond, micro: microsecond },
      true,
    );
  }

  /**
   * Dart `DateTime(...)` / `DateTime.utc(...)`: every component is normalized arithmetically first
   * (month 13 → January next year, day 0 → last day of the previous month, hour -1 → 23:00 the
   * day before, milliseconds/microseconds carried), then a local value is resolved to an instant
   * once — so a time in a DST gap moves forward like Dart (unlike `parse`, which keeps backup
   * strings as written). Values outside Dart's range (±8.64e15 ms) throw.
   */
  private static fromComponents(f: Fields, isUtc: boolean): DartDateTime {
    for (const v of Object.values(f)) {
      if (!Number.isInteger(v)) throw new Error(`DateTime components must be integers: ${v}`);
    }
    const micro = ((f.micro % 1000) + 1000) % 1000;
    const carryMs = (f.micro - micro) / 1000;
    // Normalize with exact integer calendar arithmetic (proleptic Gregorian, like Dart), so no
    // intermediate value can overflow JS Date; only the final instant is range-checked.
    const year = f.year + Math.floor((f.month - 1) / 12);
    const month = ((((f.month - 1) % 12) + 12) % 12) + 1;
    // Sum in BigInt: components may be huge and cancel each other (e.g. +3e13 h and -1.8e15 min);
    // Number arithmetic would lose precision before the result is back in range.
    const big =
      BigInt(daysFromCivil(year, month, 1)) * 86_400_000n +
      BigInt(f.day - 1) * 86_400_000n +
      BigInt(f.hour) * 3_600_000n +
      BigInt(f.minute) * 60_000n +
      BigInt(f.second) * 1000n +
      BigInt(f.ms) +
      BigInt(carryMs);
    if (big > BigInt(2 * MAX_EPOCH_MS) || big < -BigInt(2 * MAX_EPOCH_MS)) {
      throw new Error('Date out of range');
    }
    const naiveMs = Number(big);
    const fields = fieldsFromNaiveMs(naiveMs, micro);
    const epoch = isUtc ? naiveMs : localEpoch(fields);
    if (
      Number.isNaN(epoch) ||
      Math.abs(epoch) > MAX_EPOCH_MS ||
      (epoch === MAX_EPOCH_MS && micro > 0)
    ) {
      throw new Error('Date out of range');
    }
    if (isUtc) return new DartDateTime(fields, true);
    return new DartDateTime({ ...DartDateTime.fromEpochMs(epoch, false).f, micro }, false);
  }

  /**
   * Like `local`, but null when any component rolled over (e.g. 08/27/2023 read as day/month):
   * the check Openreads' StoryGraph import does after `DateTime(y, m, d)`.
   */
  static localStrict(
    year: number,
    month = 1,
    day = 1,
    hour = 0,
    minute = 0,
    second = 0,
    millisecond = 0,
    microsecond = 0,
  ): DartDateTime | null {
    const d = DartDateTime.local(year, month, day, hour, minute, second, millisecond, microsecond);
    return d.year === year &&
      d.month === month &&
      d.day === day &&
      d.hour === hour &&
      d.minute === minute &&
      d.second === second &&
      d.millisecond === millisecond &&
      d.microsecond === microsecond
      ? d
      : null;
  }

  get year(): number {
    return this.f.year;
  }
  get month(): number {
    return this.f.month;
  }
  get day(): number {
    return this.f.day;
  }
  get hour(): number {
    return this.f.hour;
  }
  get minute(): number {
    return this.f.minute;
  }
  get second(): number {
    return this.f.second;
  }
  get millisecond(): number {
    return this.f.ms;
  }
  /** Dart `microsecond` (0–999, on top of `millisecond`). */
  get microsecond(): number {
    return this.f.micro;
  }

  /** Dart `fromMillisecondsSinceEpoch`: throws outside ±8.64e15 ms, like Dart's RangeError. */
  static fromEpochMs(ms: number, isUtc = false): DartDateTime {
    if (!Number.isFinite(ms) || Math.abs(ms) > MAX_EPOCH_MS) {
      throw new RangeError(`Date out of range: ${ms} ms since epoch`);
    }
    const d = new Date(ms);
    return new DartDateTime(
      isUtc
        ? {
            year: d.getUTCFullYear(),
            month: d.getUTCMonth() + 1,
            day: d.getUTCDate(),
            hour: d.getUTCHours(),
            minute: d.getUTCMinutes(),
            second: d.getUTCSeconds(),
            ms: d.getUTCMilliseconds(),
            micro: 0,
          }
        : {
            year: d.getFullYear(),
            month: d.getMonth() + 1,
            day: d.getDate(),
            hour: d.getHours(),
            minute: d.getMinutes(),
            second: d.getSeconds(),
            ms: d.getMilliseconds(),
            micro: 0,
          },
      isUtc,
    );
  }

  /** Dart `DateTime.parse`. Throws on invalid input. */
  static parse(input: string): DartDateTime {
    const m = PARSE_FORMAT.exec(input);
    if (!m) throw new Error(`Invalid date format: ${input}`);
    // Dart uses the first 6 fraction digits; extra digits are ignored.
    const frac = (m[7] ?? '').slice(0, 6).padEnd(6, '0');
    const fields: Fields = {
      year: Number(m[1]),
      month: Number(m[2]),
      day: Number(m[3]),
      hour: m[4] ? Number(m[4]) : 0,
      minute: m[5] ? Number(m[5]) : 0,
      second: m[6] ? Number(m[6]) : 0,
      ms: Number(frac.slice(0, 3)),
      micro: Number(frac.slice(3, 6)),
    };
    if (m[8] === undefined && isValidWallClock(fields)) {
      if (Number.isNaN(localEpoch(fields))) throw new Error(`Date out of range: ${input}`);
      return new DartDateTime(fields, false);
    }

    // Out-of-range fields (Feb 31, hour 24, month 0...) are normalized like Dart does, through
    // the corresponding instant; zone offsets are applied the same way.
    let offsetMin = 0;
    if (m[9]) {
      const sign = m[9] === '-' ? -1 : 1;
      offsetMin = sign * (Number(m[10]) * 60 + Number(m[11] ?? '0'));
    }
    const isUtc = m[8] !== undefined;
    const ms = isUtc ? utcEpoch(fields) - offsetMin * 60_000 : localEpoch(fields);
    if (Number.isNaN(ms)) throw new Error(`Date out of range: ${input}`);
    const normalized = DartDateTime.fromEpochMs(ms, isUtc);
    return new DartDateTime({ ...normalized.f, micro: fields.micro }, isUtc);
  }

  static tryParse(input: string | null | undefined): DartDateTime | null {
    if (input == null) return null;
    try {
      return DartDateTime.parse(input);
    } catch {
      return null;
    }
  }

  /** Milliseconds since epoch (local times resolved in the current time zone). */
  get epochMs(): number {
    return this.isUtc ? utcEpoch(this.f) : localEpoch(this.f);
  }

  get micro(): number {
    return this.f.micro;
  }

  get microsecondsSinceEpoch(): number {
    return this.epochMs * 1000 + this.f.micro;
  }

  compareTo(other: DartDateTime): number {
    return Math.sign(this.microsecondsSinceEpoch - other.microsecondsSinceEpoch);
  }

  /** Dart `isAfter`: strictly later instant (microsecond precision). */
  isAfter(other: DartDateTime): boolean {
    return this.compareTo(other) > 0;
  }

  /** Dart `isBefore`. */
  isBefore(other: DartDateTime): boolean {
    return this.compareTo(other) < 0;
  }

  /** Dart `difference(other)` as a Duration subset: microseconds, and days truncated toward zero. */
  difference(other: DartDateTime): { inMicroseconds: number; inDays: number } {
    const us = this.microsecondsSinceEpoch - other.microsecondsSinceEpoch;
    return { inMicroseconds: us, inDays: Math.trunc(us / 86_400_000_000) };
  }

  equals(other: DartDateTime): boolean {
    return this.isUtc === other.isUtc && this.compareTo(other) === 0;
  }

  toDate(): Date {
    return new Date(this.epochMs);
  }

  /** Dart `toIso8601String()`. */
  toIso8601String(): string {
    const f = this.f;
    const y = f.year >= -9999 && f.year <= 9999 ? fourDigits(f.year) : sixDigits(f.year);
    const base = `${y}-${two(f.month)}-${two(f.day)}T${two(f.hour)}:${two(f.minute)}:${two(f.second)}.${three(f.ms)}`;
    const micro = f.micro === 0 ? '' : three(f.micro);
    return `${base}${micro}${this.isUtc ? 'Z' : ''}`;
  }

  toString(): string {
    return this.toIso8601String();
  }
}

/** Days since 1970-01-01 for a proleptic Gregorian date (H. Hinnant's days_from_civil). */
function daysFromCivil(y: number, m: number, d: number): number {
  const yy = m <= 2 ? y - 1 : y;
  const era = Math.floor(yy / 400);
  const yoe = yy - era * 400;
  const doy = Math.floor((153 * (m + (m > 2 ? -3 : 9)) + 2) / 5) + d - 1;
  const doe = yoe * 365 + Math.floor(yoe / 4) - Math.floor(yoe / 100) + doy;
  return era * 146097 + doe - 719468;
}

/** Inverse of daysFromCivil. */
function civilFromDays(z: number): { year: number; month: number; day: number } {
  const zz = z + 719468;
  const era = Math.floor(zz / 146097);
  const doe = zz - era * 146097;
  const yoe = Math.floor(
    (doe - Math.floor(doe / 1460) + Math.floor(doe / 36524) - Math.floor(doe / 146096)) / 365,
  );
  const doy = doe - (365 * yoe + Math.floor(yoe / 4) - Math.floor(yoe / 100));
  const mp = Math.floor((5 * doy + 2) / 153);
  const day = doy - Math.floor((153 * mp + 2) / 5) + 1;
  const month = mp + (mp < 10 ? 3 : -9);
  return { year: yoe + era * 400 + (month <= 2 ? 1 : 0), month, day };
}

/** Calendar fields of a millisecond count since 1970 in a zone-less (UTC-like) calendar. */
function fieldsFromNaiveMs(ms: number, micro: number): Fields {
  const days = Math.floor(ms / 86_400_000);
  let rem = ms - days * 86_400_000;
  const hour = Math.floor(rem / 3_600_000);
  rem -= hour * 3_600_000;
  const minute = Math.floor(rem / 60_000);
  rem -= minute * 60_000;
  const second = Math.floor(rem / 1000);
  return { ...civilFromDays(days), hour, minute, second, ms: rem - second * 1000, micro };
}

/** Dart's DateTime range: ±100,000,000 days from the epoch. */
const MAX_EPOCH_MS = 8.64e15;

function localEpoch(f: Fields): number {
  const d = new Date(0);
  d.setFullYear(f.year, f.month - 1, f.day);
  d.setHours(f.hour, f.minute, f.second, f.ms);
  return d.getTime();
}

function isValidWallClock(f: Fields): boolean {
  const leap = f.year % 4 === 0 && (f.year % 100 !== 0 || f.year % 400 === 0);
  const maxDay = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][f.month - 1] ?? 0;
  return (
    f.day >= 1 &&
    f.day <= maxDay &&
    f.hour >= 0 &&
    f.hour <= 23 &&
    f.minute >= 0 &&
    f.minute <= 59 &&
    f.second >= 0 &&
    f.second <= 59 &&
    Math.abs(f.year) <= 275759
  );
}

function utcEpoch(f: Fields): number {
  const d = new Date(0);
  d.setUTCFullYear(f.year, f.month - 1, f.day);
  d.setUTCHours(f.hour, f.minute, f.second, f.ms);
  return d.getTime();
}

const two = (n: number) => String(n).padStart(2, '0');
const three = (n: number) => String(n).padStart(3, '0');
function fourDigits(n: number): string {
  const abs = String(Math.abs(n)).padStart(4, '0');
  return n < 0 ? `-${abs}` : abs;
}
function sixDigits(n: number): string {
  const abs = String(Math.abs(n)).padStart(6, '0');
  return n < 0 ? `-${abs}` : `+${abs}`;
}
