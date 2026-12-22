// Port of lib/model/reading_time.dart.
import { plural } from '../core/i18n/en';
export class ReadingTime {
  constructor(
    readonly milliSeconds: number,
    readonly days: number,
    readonly hours: number,
    readonly minutes: number,
  ) {}

  static fromMilliSeconds(milliSeconds: number): ReadingTime {
    let seconds = Math.trunc(milliSeconds / 1000);
    const days = Math.trunc(seconds / 86400) || 0;
    seconds = ((seconds % 86400) + 86400) % 86400;
    const hours = Math.trunc(seconds / 3600) || 0;
    seconds = ((seconds % 3600) + 3600) % 3600;
    const minutes = Math.trunc(seconds / 60) || 0;
    return new ReadingTime(milliSeconds, days, hours, minutes);
  }

  static toMilliSeconds(days: number, hours: number, minutes: number): ReadingTime {
    const seconds = days * 86400 + hours * 3600 + minutes * 60;
    return new ReadingTime(seconds * 1000, days, hours, minutes);
  }

  /** Dart `toString()`: non-zero days, hours, minutes with plural labels, space-separated. */
  format(): string {
    const parts: string[] = [];
    if (this.days !== 0) parts.push(plural('day', this.days));
    if (this.hours !== 0) parts.push(plural('hour', this.hours));
    if (this.minutes !== 0) parts.push(plural('minute', this.minutes));
    return parts.join(' ');
  }
}
