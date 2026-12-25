import { describe, expect, it } from 'vitest';
import { assemble } from '../../../scripts/discover/assemble';
import { detailsOf, type Chosen } from '../../../scripts/discover/details';
import {
  NewTitles,
  worksToConfirm,
  type WaitingTitles,
} from '../../../scripts/discover/new-titles';
import { NO_COVER, WRONG_TITLES } from '../../../scripts/discover/by-hand';
import { noState } from '../../../scripts/discover/state';
import { work } from './works';

const catalogue = (title: string, italian?: string) =>
  assemble(
    [
      {
        work: 1,
        title,
        authors: ['Ann Lee'],
        year: 2001,
        pages: 0,
        cover: 0,
        genre: 0,
        readers: 50,
        series: null,
        titles: italian === undefined ? {} : { it: italian },
        also: [],
        like: [],
      },
    ],
    '2026-11-25',
  );

describe('new titles', () => {
  const titles = (
    waiting: [string, { title: string; since: string }][],
    { before = catalogue('Night Tide', 'Marea'), unanswered = [] as number[] } = {},
  ) =>
    new NewTitles({
      before,
      waiting: new Map(waiting) satisfies WaitingTitles,
      today: '2026-12-25',
      unanswered: new Set(unanswered),
    });
  const seen = (title: string, since: string): [string, { title: string; since: string }] => [
    '1 it',
    { title, since },
  ];

  it('wait, and the old one stays', () => {
    const news = titles([]);
    expect(news.choose(1, 'it', 'yea', false)).toBe('Marea');
    expect(news.choose(1, 'de', 'yea', false)).toBeUndefined();
    expect([...news.result(new Set([1])).waiting]).toEqual([
      ['1 it', { title: 'yea', since: '2026-12-25' }],
      ['1 de', { title: 'yea', since: '2026-12-25' }],
    ]);
    // Books that are not in the file need not be remembered.
    expect(news.result(new Set([2])).waiting.size).toBe(0);
  });

  it('are shown after 25 days, if they are the same and somebody has asked', () => {
    const chosen = (since: string, title = 'Marea notturna', unanswered: number[] = []) =>
      titles([seen('Marea notturna', since)], { unanswered }).choose(1, 'it', title, false);
    expect(chosen('2026-11-30')).toBe('Marea notturna');
    expect(chosen('2026-12-01')).toBe('Marea');
    expect(chosen('2026-11-01', 'yea')).toBe('Marea');
    expect(chosen('2026-11-01', 'Marea notturna', [1])).toBe('Marea');
    const news = titles([seen('Marea notturna', '2026-11-30')]);
    news.choose(1, 'it', 'Marea notturna', false);
    expect(news.result(new Set([1]))).toEqual({
      waiting: new Map(),
      letIn: new Map([['1 it', 'Marea notturna']]),
    });
  });

  it('are shown at once when they are sure, when only the writing differs, and in the first file', () => {
    expect(titles([]).choose(1, 'it', 'Marea notturna', true)).toBe('Marea notturna');
    expect(titles([]).choose(1, 'it', 'La marea', false)).toBe('La marea');
    const first = new NewTitles({
      before: null,
      waiting: new Map(),
      today: '2026-12-25',
      unanswered: new Set(),
    });
    expect(first.choose(1, 'it', 'yea', false)).toBe('yea');
  });

  it('are asked about again only when they have waited', () => {
    const waiting = new Map([
      seen('yea', '2026-11-30'),
      ['20 de', { title: 'Flut', since: '2026-12-10' }] as const,
    ]);
    expect([...worksToConfirm(waiting, '2026-12-25')]).toEqual([1]);
  });
});

describe('the English title of a book that nobody has rated', () => {
  const shown = (title: string, label?: string) => {
    const state = noState();
    if (label !== undefined)
      state.facts.set(1, { labels: { en: label }, articles: {}, year: null, series: null });
    const chosen: Chosen[] = [
      {
        more: {
          work: work(1, title, 'Ann Lee'),
          author: 'Ann Lee',
          year: 2001,
          worth: 1,
          kind: 'known',
        },
      },
    ];
    const newTitles = new NewTitles({
      before: catalogue('The Night Tide'),
      waiting: new Map(),
      today: '2026-12-25',
      unanswered: new Set(),
    });
    return detailsOf(chosen, state, { thisYear: 2026, ratingsOf: () => 4, newTitles })[0]!.title;
  };

  it('changes at once only when two sources agree', () => {
    expect(shown('Buy the Course')).toBe('The Night Tide');
    expect(shown('The Tide at Night', 'The Tide at Night')).toBe('The Tide at Night');
  });
});

describe('the lists by hand', () => {
  const detailOf = (id: number, title: string, labels: Record<string, string>) => {
    const state = noState();
    state.facts.set(id, { labels, articles: {}, year: null, series: null });
    const chosen: Chosen[] = [
      {
        more: {
          work: work(id, title, 'Ann Lee', { cover: 7 }),
          author: 'Ann Lee',
          year: 2001,
          worth: 1,
          kind: 'known',
        },
      },
    ];
    return detailsOf(chosen, state, { thisYear: 2026, ratingsOf: () => 4 })[0]!;
  };

  it('take away what a source says wrongly, and nothing else', () => {
    const [id, wrong] = [...WRONG_TITLES].find(([, { es }]) => es !== undefined)!;
    expect(detailOf(id, 'Night Tide', { es: wrong.es! }).titles.es).toBeUndefined();
    expect(detailOf(id, 'Night Tide', { es: 'La marea alta' }).titles.es).toBe('La marea alta');
    expect(detailOf(1, 'Night Tide', { es: wrong.es! }).titles.es).toBeDefined();
  });

  it('take away covers that show nothing', () => {
    expect(detailOf([...NO_COVER][0]!, 'Night Tide', {}).cover).toBe(0);
    expect(detailOf(1, 'Night Tide', {}).cover).toBe(7);
  });
});

it('writes letters with their accents as one', () => {
  const { title, authors, titles } = assemble(
    [
      {
        work: 1,
        title: 'Mare\u0301e',
        authors: ['E\u0301va Lee'],
        year: 2001,
        pages: 0,
        cover: 0,
        genre: 0,
        readers: 50,
        series: null,
        titles: { fr: 'Mare\u0301e haute' },
        also: [],
        like: [],
      },
    ],
    '2026-12-25',
  );
  expect([title[0], authors[0], titles.fr?.[0]]).toEqual(['Marée', 'Éva Lee', 'Marée haute']);
});
