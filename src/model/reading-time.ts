// Port of lib/model/reading_time.dart (toString/i18n comes with the UI in a later phase).
export class ReadingTime {
  constructor(
    readonly milliSeconds: number,
    readonly days: number,
    readonly hours: number,
    readonly minutes: number,
  ) {}

  static fromMilliSeconds(milliSeconds: number): ReadingTime {
    let seconds = Math.trunc(milliSeconds / 1000);
    const days = Math.trunc(seconds / 86400);
    seconds = seconds % 86400;
    const hours = Math.trunc(seconds / 3600);
    seconds %= 3600;
    const minutes = Math.trunc(seconds / 60);
    return new ReadingTime(milliSeconds, days, hours, minutes);
  }

  static toMilliSeconds(days: number, hours: number, minutes: number): ReadingTime {
    const seconds = days * 86400 + hours * 3600 + minutes * 60;
    return new ReadingTime(seconds * 1000, days, hours, minutes);
  }
}
