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
   */
  private constructor(
    private readonly f: Fields,
    readonly isUtc: boolean,
  ) {}

  /** Dart `DateTime.now()` (local, millisecond precision in browsers). */
  static now(clock: () => number = Date.now): DartDateTime {
    return DartDateTime.fromEpochMs(clock(), false);
  }

  static fromEpochMs(ms: number, isUtc = false): DartDateTime {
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
    const out =
      fields.month > 12 ||
      fields.day > 31 ||
      fields.hour > 24 ||
      fields.minute > 59 ||
      fields.second > 59;
    if (m[8] === undefined && !out) return new DartDateTime(fields, false);

    // With a zone offset (or out-of-range fields, which Dart normalizes): go through UTC.
    let offsetMin = 0;
    if (m[9]) {
      const sign = m[9] === '-' ? -1 : 1;
      offsetMin = sign * (Number(m[10]) * 60 + Number(m[11] ?? '0'));
    }
    if (m[8] === undefined) {
      const d = new Date(0);
      d.setFullYear(fields.year, fields.month - 1, fields.day);
      d.setHours(fields.hour, fields.minute, fields.second, fields.ms);
      const local = DartDateTime.fromEpochMs(d.getTime(), false);
      return new DartDateTime({ ...local.f, micro: fields.micro }, false);
    }
    const utcMs = utcEpoch(fields) - offsetMin * 60_000;
    const utc = DartDateTime.fromEpochMs(utcMs, true);
    return new DartDateTime({ ...utc.f, micro: fields.micro }, true);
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
    if (this.isUtc) return utcEpoch(this.f);
    const d = new Date(0);
    d.setFullYear(this.f.year, this.f.month - 1, this.f.day);
    d.setHours(this.f.hour, this.f.minute, this.f.second, this.f.ms);
    return d.getTime();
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
