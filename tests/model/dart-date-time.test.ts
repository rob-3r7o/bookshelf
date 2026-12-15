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

describe('DartDateTime.local / .utc (Dart DateTime(y, m, d, ...) constructors)', () => {
  it('keeps valid fields and exposes them through getters', () => {
    const d = DartDateTime.local(2026, 12, 15, 10, 55, 22, 537, 254);
    expect([
      d.year,
      d.month,
      d.day,
      d.hour,
      d.minute,
      d.second,
      d.millisecond,
      d.microsecond,
    ]).toEqual([2026, 12, 15, 10, 55, 22, 537, 254]);
    expect(d.isUtc).toBe(false);
    expect(d.toIso8601String()).toBe('2026-12-15T10:55:22.537254');
    expect(DartDateTime.local(2026).toIso8601String()).toBe('2026-01-01T00:00:00.000');
  });

  it('rolls invalid components over like Dart', () => {
    expect(DartDateTime.local(2023, 8, 27).toIso8601String()).toBe('2023-08-27T00:00:00.000');
    // US date 08/27/2023 read as day/month/year: month 27 → March 2025.
    expect(DartDateTime.local(2023, 27, 8).toIso8601String()).toBe('2025-03-08T00:00:00.000');
    expect(DartDateTime.local(2026, 2, 31).toIso8601String()).toBe('2026-03-03T00:00:00.000');
    expect(DartDateTime.local(2026, 1, 0).toIso8601String()).toBe('2025-12-31T00:00:00.000');
    expect(DartDateTime.local(2026, 12, 31, 24).toIso8601String()).toBe('2027-01-01T00:00:00.000');
    expect(DartDateTime.local(2026, 1, 1, 0, 0, 0, 999, 1500).toIso8601String()).toBe(
      '2026-01-01T00:00:01.000500',
    );
    expect(DartDateTime.local(2026, 1, 1, 0, 0, 0, 0, -1).toIso8601String()).toBe(
      '2025-12-31T23:59:59.999999',
    );
  });

  it('StoryGraph-style strict check: rolled-over dates differ in month/day', () => {
    const d = DartDateTime.local(2023, 27, 8);
    expect(d.month === 27 && d.day === 8).toBe(false);
  });

  it('utc keeps the Z suffix and rolls over in UTC', () => {
    const d = DartDateTime.utc(2026, 12, 32, 1);
    expect(d.isUtc).toBe(true);
    expect(d.toIso8601String()).toBe('2027-01-01T01:00:00.000Z');
  });

  it('getters on parsed values', () => {
    const d = DartDateTime.parse('2020-02-29T23:59:59.999999');
    expect([d.year, d.month, d.day, d.millisecond, d.microsecond]).toEqual([2020, 2, 29, 999, 999]);
  });
});

describe('DartDateTime constructors — review fixes', () => {
  it('negative time components roll back like Dart', () => {
    expect(DartDateTime.utc(2026, 1, 1, -1).toIso8601String()).toBe('2025-12-31T23:00:00.000Z');
    expect(DartDateTime.local(2026, 1, 1, 0, -1).toIso8601String()).toBe('2025-12-31T23:59:00.000');
    expect(DartDateTime.utc(2026, 1, 1, 0, 0, -1).hour).toBe(23);
  });

  it('carries milliseconds before resolving the time zone', () => {
    expect(DartDateTime.local(2026, 3, 29, 0, 0, 0, 10_800_000).toIso8601String()).toBe(
      DartDateTime.local(2026, 3, 29, 3).toIso8601String(),
    );
  });

  it.runIf(process.env.TZ === 'America/Santiago')(
    'a local time in a DST gap moves forward like Dart (Santiago, 2026-09-06 00:00)',
    () => {
      expect(DartDateTime.local(2026, 9, 6).toIso8601String()).toBe('2026-09-06T01:00:00.000');
      // parse keeps backup strings as written (documented deviation).
      expect(DartDateTime.parse('2026-09-06T00:00:00.000').toIso8601String()).toBe(
        '2026-09-06T00:00:00.000',
      );
    },
  );

  it('rejects values outside Dart range', () => {
    expect(DartDateTime.utc(275760, 9, 13).toIso8601String()).toBe('+275760-09-13T00:00:00.000Z');
    expect(() => DartDateTime.utc(275760, 9, 13, 0, 0, 0, 1000)).toThrow();
    expect(() => DartDateTime.utc(275760, 9, 13, 0, 0, 0, 0, 1)).toThrow();
  });

  it('localStrict returns null when a component rolled over', () => {
    expect(DartDateTime.localStrict(2023, 27, 8)).toBeNull();
    expect(DartDateTime.localStrict(2026, 2, 29)).toBeNull();
    expect(DartDateTime.localStrict(2023, 8, 27)?.toIso8601String()).toBe(
      '2023-08-27T00:00:00.000',
    );
  });
});

describe('DartDateTime constructors — range edges (review round 2)', () => {
  it('a valid local value near the top of the range does not overflow while normalizing', () => {
    // In zones east of UTC this instant is inside the range although the same wall clock in UTC
    // is not; in UTC and west of it, it is out of range.
    const offsetMin = -new Date(Date.UTC(275760, 8, 12)).getTimezoneOffset();
    if (offsetMin > 0) {
      expect(DartDateTime.local(275760, 9, 13, 0, 0).year).toBe(275760);
    } else {
      expect(() => DartDateTime.local(275760, 9, 13, 1)).toThrow();
    }
    expect(DartDateTime.local(275760, 9, 12, 0, 0).toIso8601String()).toBe(
      '+275760-09-12T00:00:00.000',
    );
    expect(DartDateTime.utc(-271821, 4, 20).toIso8601String()).toBe('-271821-04-20T00:00:00.000Z');
  });
});

describe('DartDateTime constructors — exact normalization (review round 3)', () => {
  it('components crossing year zero normalize to the range edges', () => {
    expect(DartDateTime.utc(0, -3261848, 20).toIso8601String()).toBe('-271821-04-20T00:00:00.000Z');
    expect(DartDateTime.utc(-1, 3309141, 13).toIso8601String()).toBe('+275760-09-13T00:00:00.000Z');
    expect(() => DartDateTime.utc(-1, 3309141, 13, 0, 0, 0, 0, 1)).toThrow();
    expect(() => DartDateTime.utc(0, -3261848, 19, 23, 59, 59, 999)).toThrow();
  });

  it.runIf(process.env.TZ === 'Europe/Rome')(
    'Rome: local(275760, 9, 13, 1) is inside the range (epoch 8639999996400000)',
    () => {
      expect(DartDateTime.local(275760, 9, 13, 1).epochMs).toBe(8639999996400000);
    },
  );

  it('ordinary rollover still matches Dart', () => {
    expect(DartDateTime.utc(2024, 2, 30).toIso8601String()).toBe('2024-03-01T00:00:00.000Z');
    expect(DartDateTime.utc(2023, 0, 0, 25).toIso8601String()).toBe('2022-12-01T01:00:00.000Z');
    expect(DartDateTime.utc(1600, 2, 29).toIso8601String()).toBe('1600-02-29T00:00:00.000Z');
  });
});

describe('DartDateTime constructors — cancelling components (review round 4)', () => {
  it('huge components that cancel exactly keep millisecond precision', () => {
    expect(DartDateTime.utc(2026, 1, 1, 30000000000000, -1800000000000000).toIso8601String()).toBe(
      '2026-01-01T00:00:00.000Z',
    );
    expect(
      DartDateTime.local(2026, 1, 1, 0, 0, 9007199254740, -9007199254740000).toIso8601String(),
    ).toBe('2026-01-01T00:00:00.000');
  });
});
