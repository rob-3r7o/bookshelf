// P5B-1: the language files against Openreads, the browser's language, fallback and plurals.
import { existsSync, readdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { formatDate, setDateLanguage } from '../../src/core/i18n/dates';
import { coverSearch } from '../../src/core/i18n/cover-search';
import { account } from '../../src/core/i18n/account';
import { discover } from '../../src/core/i18n/discover';
import { progressTexts } from '../../src/core/i18n/progress';
import { ratingTexts } from '../../src/core/i18n/rating';
import { findGenres } from '../../src/core/i18n/find-genres';
import { genreTexts } from '../../src/core/i18n/genres';
import { mergeTexts } from '../../src/core/i18n/merge';
import { saveFileTexts } from '../../src/core/i18n/save-file';
import { shareCover } from '../../src/core/i18n/share-cover';
import { syncTexts } from '../../src/core/i18n/sync';
import { en, plural, setTexts, t, type Texts } from '../../src/core/i18n/en';
import { LANGUAGES, OWN_TEXTS, loadTexts, matchLanguage } from '../../src/core/i18n/languages';
import { DartDateTime } from '../../src/model/dart-date-time';
// @ts-expect-error a plain script without types
import * as script from '../../scripts/languages.mjs';

const { buildLanguages, outDir, toJson, upstreamDir } = script as {
  buildLanguages: (keys: string[]) => Record<string, Texts>;
  toJson: (texts: Texts) => string;
  outDir: string;
  upstreamDir: string;
};
const files = readdirSync(outDir).map((file) => path.basename(file, '.json'));

afterEach(() => {
  setTexts('en-US', {});
  setDateLanguage('en-US');
});

describe('language files', () => {
  it.skipIf(!existsSync(upstreamDir))('are what scripts/languages.mjs writes', () => {
    const built = buildLanguages(Object.keys(en).filter((key) => !key.startsWith('bookshelf_')));
    expect(Object.keys(built).sort()).toEqual([...files].sort());
    for (const [tag, texts] of Object.entries(built))
      expect(readFileSync(path.join(outDir, `${tag}.json`), 'utf8'), tag).toBe(toJson(texts));
  });

  it('are all offered, once, and load', async () => {
    expect(LANGUAGES.map(({ tag }) => tag).sort()).toEqual([...files, 'en-US'].sort());
    for (const { tag } of LANGUAGES)
      await expect(loadTexts(tag), tag).resolves.toBeTypeOf('object');
    await expect(loadTexts('xx')).rejects.toThrow('Unknown language');
  });

  it('have the same kind of value and the same number of {} as English', async () => {
    const holes = (text: string) => text.split('{}').length;
    const english: Record<string, string | Record<string, string>> = {
      ...en,
      ...discover,
      ...coverSearch,
      ...shareCover,
      ...saveFileTexts,
      ...genreTexts,
      ...findGenres,
      ...mergeTexts,
      ...syncTexts,
      ...ratingTexts,
      ...progressTexts,
      ...account,
    };
    for (const { tag } of LANGUAGES)
      for (const [key, value] of Object.entries(await loadTexts(tag))) {
        const source = english[key]!;
        expect(typeof value, `${tag} ${key}`).toBe(typeof source);
        if (typeof value === 'string')
          expect(holes(value), `${tag} ${key}`).toBe(holes(source as string));
      }
  });
});

describe("Bookshelf's own texts", () => {
  /** The same word in the other language, on purpose (without `bookshelf_`). */
  const SAME: Record<string, string[]> = {
    'it-IT': [
      'account',
      'app_name',
      'color_lime',
      'coversync_online',
      'crop_ratio_1_1',
      'crop_ratio_2_3',
      'crop_ratio_3_4',
      'diagnostics_browser',
      'diagnostics_offline',
      'diagnostics_online',
      'diagnostics_report_heading',
      'discover_genre_fantasy',
      'discover_genre_horror',
      'discover_genre_youngadult',
      'goal_percentage',
      'licence_name',
      'privacy',
      'summary_brand',
      'sync_join_online',
    ],
    'de-DE': [
      'app_name',
      'color_cyan',
      'color_indigo',
      'color_orange',
      'color_pink',
      'coversync_online',
      'crop_original',
      'crop_ratio_1_1',
      'crop_ratio_2_3',
      'crop_ratio_3_4',
      'diagnostics_browser',
      'diagnostics_offline',
      'diagnostics_online',
      'discover_about_date_charts',
      'discover_genre_fantasy',
      'discover_genre_horror',
      'discover_genres',
      'genres_one',
      'licence_name',
      'month_april',
      'month_august',
      'month_november',
      'month_september',
      'stats_chart_format',
      'status_label',
      'summary_brand',
      'sync_join_online',
      'version_genres',
    ],
    'es-ES': [
      'app_name',
      'crop_original',
      'crop_ratio_1_1',
      'crop_ratio_2_3',
      'crop_ratio_3_4',
      'goal_percentage',
      'licence_name',
      'series_all',
      'stats_chart_total',
      'summary_brand',
    ],
    'fr-FR': [
      'app_name',
      'color_cyan',
      'color_indigo',
      'color_orange',
      'crop_original',
      'crop_ratio_1_1',
      'crop_ratio_2_3',
      'crop_ratio_3_4',
      'discover_about_sources',
      'discover_genre_biography',
      'discover_genre_fantasy',
      'discover_genre_humour',
      'discover_genre_youngadult',
      'discover_genres',
      'genres_one',
      'licence_name',
      'ol_suggestions_label',
      'privacy_contact_title',
      'progress_page',
      'progress_unit_page',
      'stats_chart_format',
      'stats_chart_total',
      'summary_brand',
      'version_genres',
    ],
  };

  it.each(Object.keys(OWN_TEXTS))(
    '%s has every one of them, and nothing left in English by mistake',
    async (tag) => {
      const texts = await loadTexts(tag);
      const ours = Object.entries({
        ...en,
        ...discover,
        ...coverSearch,
        ...shareCover,
        ...saveFileTexts,
        ...genreTexts,
        ...findGenres,
        ...mergeTexts,
        ...syncTexts,
        ...ratingTexts,
        ...progressTexts,
        ...account,
      }).filter(([key]) => key.startsWith('bookshelf_'));
      const same = ours.filter(([key, value]) => texts[key] === value).map(([key]) => key);
      for (const [key] of ours) expect(texts[key], key).toBeTruthy();
      expect(same.map((key) => key.slice('bookshelf_'.length)).sort()).toEqual(SAME[tag]);
    },
  );
});

it('our own texts replace none that Openreads has', async () => {
  for (const [tag, load] of Object.entries(OWN_TEXTS)) {
    const upstream = JSON.parse(readFileSync(path.join(outDir, `${tag}.json`), 'utf8')) as Texts;
    expect(
      Object.keys(await load()).filter((key) => key in upstream),
      tag,
    ).toEqual([]);
  }
});

describe('matchLanguage', () => {
  it.each([
    [['it'], 'it-IT'],
    [['it-CH', 'de'], 'it-IT'],
    [['de-AT'], 'de-DE'],
    [['pt'], 'pt-BR'],
    [['pt-PT'], 'pt-PT'],
    [['pt-AO'], 'pt-PT'],
    [['no'], 'nb-NO'],
    [['nn-NO'], 'nn'],
    [['zh'], 'zh-CN'],
    [['zh-Hans-SG'], 'zh-CN'],
    // Traditional Chinese is not translated upstream: the next wish, not the other script.
    [['zh-TW', 'ja'], 'ja-JP'],
    [['en-GB', 'it'], 'en-US'],
    [['hu', 'fr-CA'], 'fr-FR'],
    [['hu'], 'en-US'],
    [['', 'not a tag', 'es-MX'], 'es-ES'],
    [[], 'en-US'],
  ])('%j → %s', (wanted, tag) => expect(matchLanguage(wanted)).toBe(tag));
});

describe('texts of another language', () => {
  it('are used where they exist, English elsewhere', () => {
    setTexts('it-IT', { save: 'Salva', day: { other: '{} giorni' } });
    expect(t('save')).toBe('Salva');
    expect(t('cancel')).toBe('Cancel');
    expect(t('day.set_custom_time_title')).toBe('Days');
    expect(() => t('nope' as 'save')).toThrow('Unknown');
  });

  it('take the plural form of the language', async () => {
    setTexts('it-IT', await loadTexts('it-IT'));
    expect([plural('day', 1), plural('day', 3)]).toEqual(['1 giorno', '3 giorni']);
    // Polish asks for `few`, which upstream does not have.
    setTexts('pl-PL', { day: { one: '{} dzień', other: '{} dni' } });
    expect([plural('day', 1), plural('day', 3)]).toEqual(['1 dzień', '3 dni']);
  });

  it('dates: Gregorian years and Latin digits everywhere', () => {
    const date = DartDateTime.local(2026, 12, 5);
    setDateLanguage('it-IT');
    expect(formatDate(date)).toBe('5 dicembre 2026');
    for (const { tag } of LANGUAGES) {
      setDateLanguage(tag);
      expect(formatDate(date), tag).toMatch(/2026/);
      expect(formatDate(date), tag).toMatch(/5/);
    }
  });
});
