// Apple's genres of books and ours. Apple's have a number, in a tree of 532 on 2026-12-25:
// https://itunes.apple.com/WebObjects/MZStoreServices.woa/ws/genres?id=38
import type { Genre } from '../../src/model/discover/genres.ts';

/** Every number of Apple's once, "11001-11005" for all between; '' for those that are none of ours. */
const TABLE: readonly [ours: string, numbers: string][] = [
  ['fantasy', '10044 11001-11005 11275'],
  ['fantasy scifi', '9020'],
  // Paranormal romance: witches, dragons and fae.
  ['fantasy romance', '10058'],
  ['fantasy youngadult', '11185 11186'],
  ['scifi', '10063 10064 11006-11008'],
  ['scifi youngadult', '11183 11195'],
  ['crime', '9032 10050 10052-10055 11259'],
  ['crime historical', '10051'],
  ['crime romance', '10061'],
  ['crime society', '10149'],
  ['crime youngadult', '11191'],
  ['romance', '9003 10057 10060 10062 11040 11042 11043 11229 11231-11233 50000091'],
  ['romance historical', '10059'],
  ['romance youngadult', '11194'],
  ['horror fiction', '10046 10048'],
  ['horror youngadult', '11190'],
  ['historical fiction', '10047'],
  ['historical youngadult', '11188'],
  // With "Drama" (11047): family sagas in most countries. Plays are under "Theater" (10036).
  ['fiction', '9031 10039-10041 10045 10049 10065 11045 11047 11049 11050 50000088'],
  ['fiction classics', '10042'],
  ['classics youngadult', '11180'],
  [
    'youngadult',
    '11165 11166 11168-11179 11182 11184 11187 11189 11192 11193 11196-11201 11203-11215 ' +
      '11219-11221 11223-11226',
  ],
  ['youngadult biography', '11167'],
  ['youngadult comics', '11181'],
  ['youngadult history', '11202'],
  ['youngadult humour', '11216 11217'],
  ['youngadult poetry', '11218'],
  ['youngadult science', '11222'],
  ['children', '9010 10081 10082 11086-11164'],
  [
    'comics',
    '9026 10015 10016 11051-11053 11337-11349 50000071 50000072 50000074-50000087 50000089 ' +
      '50000090 50000094-50000120',
  ],
  // With plays (10036), which Apple counts among the arts.
  ['poetry', '10036 10093'],
  ['humour', '9012 11246'],
  ['biography', '9008 11027 11029 11030 11032 11033 11036 11038 11039'],
  ['biography business', '11028'],
  ['biography history', '11031 11034'],
  ['biography society', '11035'],
  ['biography science', '11037'],
  ['history', '9015 10070-10080 11228'],
  ['history society', '11071'],
  ['history science', '10115'],
  [
    'science',
    '9019 9027 10017-10025 10085 10086 10088 10111-10114 10116-10118 10137 11063-11069 ' +
      '11295-11312 11329-11336',
  ],
  // Health, psychology, spirituality, self-help, family.
  ['mind', '9025 9030 10004 10038 10069 10094 10119 11062 11273 11274'],
  ['business', '9009 10005-10014 11243-11245'],
  // Politics, social science, education, law, media.
  ['society', '9034 10037 10083 10120 11009-11016 11070 11072-11076 11227 11260-11266 11327'],
  // With religion.
  ['philosophy', '9018 10003 10091 10105-10110 11077-11084 11247 11317 11319 11320'],
  // Arts, food, travel, home, sports.
  [
    'leisure',
    '9004 9007 9024 9028 9035 10001 10002 10026-10035 10067 10068 10087 10089 10090 10092 ' +
      '10121-10135 10138-10148 11018-11026 11054-11061 11234 11236 11255',
  ],
  // Reference, languages, essays and books about literature; and what only says "nonfiction".
  ['', '9002 9029 9033 10066 10084 10095-10104 10136 11017 11044 11046 11085 11276-11294'],
];

/** Erotica, erotic romance, erotic manga: left out everywhere. Apple leaves the first two out itself. */
const EROTICA: ReadonlySet<string> = new Set(['10043', '10056', '50000073']);
/** Some of it is filed as something milder. Among novels and comics, only that has these words in its titles. */
const MILDER: readonly Genre[] = ['romance', 'fiction', 'comics'];
const EXPLICIT =
  /(?<!\p{L})(?:sexe?|sexo|sesso|seks|milf|bdsm|slut(?:s|ty)?|gangbang|hotwife|(?:erot|erót|érot|eroot|porn)\p{L}*)(?!\p{L})/iu;

const numbersOf = (list: string): string[] =>
  list.split(' ').flatMap((part) => {
    const [from = 0, to = from] = part.split('-').map(Number);
    return Array.from({ length: to - from + 1 }, (_, i) => String(from + i));
  });

const OURS: ReadonlyMap<string, readonly Genre[]> = new Map(
  TABLE.flatMap(([ours, numbers]) => {
    const genres = ours.split(' ').filter((name) => name !== '') as Genre[];
    return numbersOf(numbers).map((number) => [number, genres] as const);
  }),
);

/** What is a genre of Apple's in ours? Null for a number that Apple did not have when the table was made. */
export const genresOfApple = (number: string): readonly Genre[] | null =>
  OURS.get(number) ?? (EROTICA.has(number) ? [] : null);

export const isErotica = (number: string, title: string): boolean =>
  EROTICA.has(number) ||
  (EXPLICIT.test(title) && (genresOfApple(number) ?? []).some((genre) => MILDER.includes(genre)));

/** "Sci-Fi & Fantasy" is one of the two: the charts of the genres below it may tell which. */
export const SCIFI_OR_FANTASY = '9020';

export interface GenreSource {
  /** The genres of Apple's whose charts make the chart of ours. */
  charts: readonly string[];
  /** A genre whose chart has the books of all `charts` in one order. */
  within?: string;
  /** The genres above, which are all that Apple writes for some books of `charts`. */
  above?: readonly string[];
  /** A genre below that is another one of ours. */
  without?: string;
}

export const GENRE_SOURCES: Readonly<Record<Genre, GenreSource>> = {
  fantasy: { charts: ['10044'], above: ['9020'] },
  // Apple has two genres of this name.
  scifi: { charts: ['10063', '10064'], within: '9020', above: ['9020'] },
  crime: { charts: ['9032'] },
  romance: { charts: ['9003'] },
  horror: { charts: ['10048'], above: ['9031'] },
  historical: { charts: ['10047'], above: ['9031'] },
  fiction: { charts: ['9031'] },
  classics: { charts: ['10042'], above: ['9031'] },
  youngadult: { charts: ['11165'] },
  children: { charts: ['11086'] },
  comics: { charts: ['9026'] },
  poetry: { charts: ['10093', '10036'], above: ['9031', '9007'] },
  humour: { charts: ['9012'] },
  biography: { charts: ['9008'] },
  history: { charts: ['9015'] },
  science: { charts: ['9019'] },
  mind: { charts: ['9025'] },
  business: { charts: ['9009'] },
  society: { charts: ['9034', '10120'], above: ['9002'] },
  philosophy: { charts: ['10091', '9018'], above: ['9002'] },
  leisure: { charts: ['9007', '9028', '9004', '9024', '9035'], without: '10036' },
};

/** All of Apple's charts that `GENRE_SOURCES` needs, each once. */
export const NEEDED_CHARTS: readonly string[] = [
  ...new Set(
    Object.values(GENRE_SOURCES).flatMap(({ charts, within }) =>
      within === undefined ? charts : [within, ...charts],
    ),
  ),
];
