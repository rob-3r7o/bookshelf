import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { GENRES } from '../../src/model/discover/genres';
import { formatDate, formatDateTime, formatTime } from '../../src/core/i18n/dates';
import { account } from '../../src/core/i18n/account';
import { coverSearch, tc, type CoverSearchKey } from '../../src/core/i18n/cover-search';
import { discover, td, type DiscoverKey } from '../../src/core/i18n/discover';
import { progressTexts } from '../../src/core/i18n/progress';
import { ratingTexts } from '../../src/core/i18n/rating';
import { findGenres } from '../../src/core/i18n/find-genres';
import { genreTexts } from '../../src/core/i18n/genres';
import { mergeTexts } from '../../src/core/i18n/merge';
import { saveFileTexts } from '../../src/core/i18n/save-file';
import { shareCover } from '../../src/core/i18n/share-cover';
import { syncTexts } from '../../src/core/i18n/sync';
import { allStringKeys, en, plural, setTexts, t, type StringKey } from '../../src/core/i18n/en';
import { DartDateTime } from '../../src/model/dart-date-time';

const UPSTREAM = path.resolve(
  import.meta.dirname,
  '../../../openreads/assets/translations/en-US.json',
);
const hasUpstream = existsSync(UPSTREAM);

describe.skipIf(!hasUpstream)('en.ts against upstream en-US.json', () => {
  const upstream = (): Record<string, unknown> =>
    JSON.parse(readFileSync(UPSTREAM, 'utf8')) as Record<string, unknown>;

  it('has the same key names and identical values for every non-Bookshelf key', () => {
    const up = upstream();
    const ours = Object.entries(en).filter(([k]) => !k.startsWith('bookshelf_'));
    expect(ours.length).toBeGreaterThanOrEqual(115);
    for (const [k, v] of ours) expect(up[k], k).toEqual(v);
  });

  it('keeps nested plural keys with upstream names', () => {
    const up = upstream() as Record<string, Record<string, string>>;
    for (const k of ['day', 'hour', 'minute'] as const) {
      expect(Object.keys(en[k]).sort(), k).toEqual(Object.keys(up[k] ?? {}).sort());
    }
  });

  it('never reuses an upstream name for a Bookshelf-only key', () => {
    const up = upstream();
    for (const k of [
      ...Object.keys(en),
      ...Object.keys(discover),
      ...Object.keys(coverSearch),
      ...Object.keys(shareCover),
      ...Object.keys(saveFileTexts),
      ...Object.keys(genreTexts),
      ...Object.keys(findGenres),
      ...Object.keys(mergeTexts),
      ...Object.keys(syncTexts),
      ...Object.keys(ratingTexts),
      ...Object.keys(progressTexts),
      ...Object.keys(account),
    ])
      if (k.startsWith('bookshelf_')) expect(k in up, k).toBe(false);
  });
});

describe('Phase 4 strings', () => {
  it('includes the upstream keys from inventory §7, including shared duration plurals', () => {
    // `language` (the poster's own choice) is in en.ts since Phase 5B.
    const required = [
      'add_books_and_come_back',
      'add_pages_goal',
      'all_books_by_status',
      'all_ratings',
      'all_years',
      'april_short',
      'are_you_sure',
      'august_short',
      'average_pages',
      'average_rating',
      'average_reading_time',
      'book_format_audiobook_plural',
      'book_format_ebook_plural',
      'book_format_paper_plural',
      'books_challenge',
      'books_finished',
      'books_for_later',
      'books_in_progress',
      'books_lowercase',
      'cancel',
      'click_here_to_set_challenge',
      'customize',
      'day',
      'december_short',
      'export_successful',
      'fastest_book',
      'february_short',
      'finish_date',
      'finished_books',
      'finished_books_by_month',
      'finished_pages',
      'finished_pages_by_month',
      'hide_rereads',
      'hour',
      'internal_error',
      'january_short',
      'july_short',
      'june_short',
      'longest_book',
      'march_short',
      'may_short',
      'minute',
      'my_year_in_books',
      'no',
      'november_short',
      'october_short',
      'only_books_with_covers',
      'pages_challenge',
      'pages_lowercase',
      'rating',
      'reading_goal',
      'reading_goal_change_warning',
      'save',
      'september_short',
      'share',
      'share_year_in_books',
      'shortest_book',
      'slowest_book',
      'sort_by',
      'theme_mode_dark',
      'theme_mode_light',
      'title',
      'yes',
    ];
    expect(Object.keys(en)).toEqual(expect.arrayContaining(required));
  });

  it('distinguishes reading counts from signed page totals and the All fallback', () => {
    expect(t('bookshelf_stats_chart_books_explanation')).toContain(
      'Each finished reading counts once',
    );
    expect(t('bookshelf_stats_chart_pages_explanation')).toContain('negative totals below zero');
    expect(t('bookshelf_stats_all_explanation')).toContain('one for a book with no readings');
    expect(t('bookshelf_stats_all_explanation')).toContain('Unfinished readings add nothing');
    expect(t('bookshelf_summary_filtered_count', [1])).toBe('Matching readings: 1');
    expect(t('bookshelf_summary_filtered_count', [2])).toBe('Matching readings: 2');
  });
});

describe('t', () => {
  it('returns values and nested sub-keys', () => {
    expect(t('save')).toBe('Save');
    expect(t('day.set_custom_time_title')).toBe('Days');
    expect(t('hour.set_custom_time_title')).toBe('Hours');
    expect(t('minute.set_custom_time_title')).toBe('Minutes');
  });

  it('substitutes {} positionally, leaving missing ones', () => {
    expect(t('read_x_times', [3])).toBe('Read 3 times');
    expect(t('read_x_times')).toBe('Read {} times');
    expect(t('bookshelf_aria_remove_tag', ['sea'])).toBe('Remove tag sea');
    expect(t('save', ['unused'])).toBe('Save');
  });

  it('resolves every key it lists, with no unknown keys and no plural objects', () => {
    const keys = allStringKeys();
    expect(keys).toContain('day.set_custom_time_title');
    for (const k of keys) expect(typeof t(k)).toBe('string');
    expect(() => t('nope' as StringKey)).toThrow(/Unknown/);
    expect(() => t('day' as unknown as StringKey)).toThrow(/plural/);
  });

  it('counts the Bookshelf-only keys', () => {
    expect(Object.keys(en).filter((k) => k.startsWith('bookshelf_'))).toHaveLength(476);
  });

  // Keys that come from Openreads stay, used or not; our own do not.
  it('has no Bookshelf-only key that the app never names', () => {
    const source = readdirSync('src', { recursive: true, encoding: 'utf8' })
      // The files of texts name every key.
      .filter((f) => /\.tsx?$/.test(f) && !f.startsWith(path.join('core', 'i18n')))
      .map((f) => readFileSync(path.join('src', f), 'utf8'))
      .join('\n');
    const named = new Set([
      ...(source.match(/bookshelf_\w+/g) ?? []),
      // Put together from the genre in `listedName`.
      ...GENRES.map((genre) => `bookshelf_discover_genre_${genre}`),
    ]);
    const ours = [
      ...Object.keys(en),
      ...Object.keys(discover),
      ...Object.keys(coverSearch),
      ...Object.keys(shareCover),
      ...Object.keys(saveFileTexts),
      ...Object.keys(genreTexts),
      ...Object.keys(findGenres),
      ...Object.keys(mergeTexts),
      ...Object.keys(syncTexts),
      ...Object.keys(ratingTexts),
      ...Object.keys(progressTexts),
      ...Object.keys(account),
    ];
    expect(ours.filter((k) => k.startsWith('bookshelf_') && !named.has(k))).toEqual([]);
  });
});

describe('td, for the texts loaded with Discover', () => {
  afterEach(() => setTexts('en', {}));
  const key: DiscoverKey = 'bookshelf_discover_about';

  it('names them all alike, and none that is in en.ts too', () => {
    for (const k of Object.keys(discover)) {
      expect(k).toMatch(/^bookshelf_discover_/);
      expect(k in en, k).toBe(false);
    }
  });

  it('gives the text of the language, else the English one', () => {
    expect(td(key)).toBe(discover[key]);
    setTexts('it-IT', { [key]: 'Informazioni su {}' });
    expect(td(key, ['Dune'])).toBe('Informazioni su Dune');
    setTexts('nl-NL', {});
    expect(td(key)).toBe(discover[key]);
  });

  it('keeps each value of an English text in its own direction among right-to-left ones', () => {
    const date = '25 ديسمبر 2026';
    setTexts('ar-SA', {});
    expect(td('bookshelf_discover_about_date_catalogue', [date])).toContain(`\u2068${date}\u2069`);
    setTexts('nl-NL', {});
    expect(td('bookshelf_discover_about_date_catalogue', [date])).not.toContain('\u2068');
  });
});

describe("tc, for the texts loaded with the cover search's dialog", () => {
  afterEach(() => setTexts('en', {}));
  const key: CoverSearchKey = 'bookshelf_cover_search_count';

  it('names them all alike, and none that is in en.ts too', () => {
    for (const k of Object.keys(coverSearch)) {
      expect(k).toMatch(/^bookshelf_cover_search_/);
      expect(k in en, k).toBe(false);
    }
  });

  it('gives the text of the language, else the English one', () => {
    expect(tc(key, [2])).toBe('Covers found: 2');
    setTexts('it-IT', { [key]: 'Copertine trovate: {}' });
    expect(tc(key, [2])).toBe('Copertine trovate: 2');
    setTexts('nl-NL', {});
    expect(tc(key, [2])).toBe('Covers found: 2');
  });
});

describe('plural', () => {
  it('uses one for 1 and other for everything else, including 0', () => {
    expect(plural('day', 1)).toBe('1 day');
    expect(plural('day', 0)).toBe('0 days');
    expect(plural('day', 2)).toBe('2 days');
    expect(plural('hour', 1)).toBe('1 hour');
    expect(plural('hour', 25)).toBe('25 hours');
    expect(plural('minute', 1)).toBe('1 minute');
    expect(plural('minute', 59)).toBe('59 minutes');
  });

  it('treats a key without plural forms as a plain template', () => {
    expect(plural('read_x_times', 1)).toBe('Read 1 times');
    expect(plural('read_x_times', 7)).toBe('Read 7 times');
  });
});

describe('dates', () => {
  const originalTz = process.env.TZ;
  afterEach(() => {
    if (originalTz === undefined) delete process.env.TZ;
    else process.env.TZ = originalTz;
  });

  it('formats like DateFormat.yMMMMd (en-US) with a 24 h time, hour unpadded', () => {
    const d = DartDateTime.parse('2026-12-15T09:05:00.000');
    expect(formatDate(d)).toBe('December 15, 2026');
    expect(formatTime(d)).toBe('9:05');
    expect(formatDateTime(d)).toBe('December 15, 2026 9:05');
    expect(formatDateTime(DartDateTime.parse('2024-01-03T23:30:59.999'))).toBe(
      'January 3, 2024 23:30',
    );
    expect(formatTime(DartDateTime.parse('2024-01-03T00:00:00.000'))).toBe('0:00');
  });

  it('pads minutes for "Modified on" too (Dart printed 9:5)', () => {
    expect(formatTime(DartDateTime.parse('2026-12-10T07:05:03.250001'))).toBe('7:05');
  });

  it('is independent of the browser time zone', () => {
    const d = DartDateTime.parse('2026-03-01T00:30:00.000');
    for (const tz of ['Pacific/Auckland', 'America/Los_Angeles', 'UTC']) {
      process.env.TZ = tz;
      expect(formatDateTime(d), tz).toBe('March 1, 2026 0:30');
    }
  });

  it('handles leap days and the year boundary', () => {
    expect(formatDate(DartDateTime.parse('2020-02-29T23:59:59.999999'))).toBe('February 29, 2020');
    expect(formatDate(DartDateTime.parse('2019-12-31T23:59:00.000'))).toBe('December 31, 2019');
  });
});
