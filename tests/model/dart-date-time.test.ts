import { describe, expect, it } from 'vitest';
import { DartDateTime } from '../../src/model/dart-date-time';

// Expected strings are what Dart's DateTime.parse(x).toIso8601String() returns.
describe('DartDateTime', () => {
  it.each([
    ['2026-01-22T11:53:02.537254', '2026-01-22T11:53:02.537254'],
    ['2026-01-27T00:00:00.000', '2026-01-27T00:00:00.000'],
    ['2026-01-27', '2026-01-27T00:00:00.000'],
    ['2026-01-27 10:05', '2026-01-27T10:05:00.000'],
    ['20260127T100500', '2026-01-27T10:05:00.000'],
    ['2026-01-27T10:05:00.5', '2026-01-27T10:05:00.500'],
    ['2026-01-27T10:05:00.1234567', '2026-01-27T10:05:00.123456'],
    ['2026-01-27T10:05:00.000001', '2026-01-27T10:05:00.000001'],
    ['2026-01-27T10:05:00.000Z', '2026-01-27T10:05:00.000Z'],
    ['2026-01-27T10:05:00+02:00', '2026-01-27T08:05:00.000Z'],
    ['2026-01-27T10:05:00.250-0130', '2026-01-27T11:35:00.250Z'],
    ['0042-03-04T00:00:00.000Z', '0042-03-04T00:00:00.000Z'],
  ])('parse(%s) round-trips as %s', (input, expected) => {
    expect(DartDateTime.parse(input).toIso8601String()).toBe(expected);
  });

  it.each(['', '2026-1-2', '2026-01-27T', 'yesterday', '2026-01-27T10:05:00 +2'])(
    'rejects %j',
    (input) => {
      expect(() => DartDateTime.parse(input)).toThrow();
      expect(DartDateTime.tryParse(input)).toBeNull();
    },
  );

  it('orders by microseconds', () => {
    const a = DartDateTime.parse('2026-01-01T00:00:00.000001');
    const b = DartDateTime.parse('2026-01-01T00:00:00.000002');
    expect(a.compareTo(b)).toBe(-1);
    expect(b.compareTo(a)).toBe(1);
    expect(a.compareTo(DartDateTime.parse('2026-01-01T00:00:00.000001'))).toBe(0);
  });

  it('now() uses the injected clock and writes millisecond precision', () => {
    const t = new Date(2026, 11, 15, 9, 30, 0, 7).getTime();
    expect(DartDateTime.now(() => t).toIso8601String()).toBe('2026-12-15T09:30:00.007');
  });
});

describe('DartDateTime across time zones', () => {
  const zones = ['America/Santiago', 'Europe/Rome', 'Asia/Kolkata', 'Pacific/Chatham', 'UTC'];
  // 2026-09-06T00:00 does not exist in Santiago (clocks jump to 01:00); Openreads stores
  // reading dates at midnight, so this must still round-trip unchanged.
  const samples = [
    '2026-09-06T00:00:00.000',
    '2026-03-29T02:30:00.000',
    '2026-01-22T11:53:02.537254',
  ];
  it.each(zones)('round-trips local strings in %s', (tz) => {
    const old = process.env.TZ;
    process.env.TZ = tz;
    try {
      for (const s of samples) expect(DartDateTime.parse(s).toIso8601String()).toBe(s);
      const a = DartDateTime.parse('2026-09-05T23:00:00.000');
      const b = DartDateTime.parse('2026-09-06T00:00:00.000');
      expect(a.compareTo(b)).toBeLessThanOrEqual(0);
    } finally {
      process.env.TZ = old;
    }
  });
});

describe('DartDateTime normalization (Dart semantics)', () => {
  it.each([
    ['2026-02-31T00:00:00.000', '2026-03-03T00:00:00.000'],
    ['2024-02-29T00:00:00.000', '2024-02-29T00:00:00.000'],
    ['2026-01-01T24:00:00.000', '2026-01-02T00:00:00.000'],
    ['2026-00-10T00:00:00.000', '2025-12-10T00:00:00.000'],
    ['2026-01-00T00:00:00.000', '2025-12-31T00:00:00.000'],
    ['2026-02-31T00:00:00.000Z', '2026-03-03T00:00:00.000Z'],
  ])('parse(%s) -> %s', (input, expected) => {
    expect(DartDateTime.parse(input).toIso8601String()).toBe(expected);
  });

  it('throws for years outside the representable range', () => {
    expect(() => DartDateTime.parse('+999999-01-01T00:00:00Z')).toThrow();
    expect(() => DartDateTime.parse('+999999-01-01T00:00:00')).toThrow();
  });
});

describe('DartDateTime range', () => {
  it('throws for local dates outside the representable range', () => {
    expect(() => DartDateTime.parse('-275000-01-01T00:00:00.000')).toThrow();
  });
});
