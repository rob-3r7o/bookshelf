import { describe, expect, it } from 'vitest';
import {
  chooseMore,
  chooseRated,
  LeftOut,
  type Quotas,
  type Rated,
  type Sources,
} from '../../../scripts/discover/choose';
import {
  detailsOf,
  factsInPlace,
  needsOwnFacts,
  titleOf,
  withoutDoubles,
  withRatedFacts,
  type Chosen,
} from '../../../scripts/discover/details';
import type { RatedBook } from '../../../scripts/discover/goodbooks';
import { noState, type State } from '../../../scripts/discover/state';
import type { Work } from '../../../scripts/discover/work-doc';
import { rated, work } from './works';

const titles = (list: readonly { work: Work }[]) => list.map(({ work: { title } }) => title);

describe('the rated books of the catalogue', () => {
  const choose = (books: RatedBook[]) => {
    const leftOut = new LeftOut();
    const works = new Map(books.map(({ id, title }) => [id, work(id, title, 'Ann Lee')]));
    works.delete(99);
    const list = chooseRated(books, works, new Map(), leftOut);
    return { titles: list.map(({ book }) => book.title), leftOut: [...leftOut.count.keys()] };
  };

  it('are books of their own', () => {
    const { titles, leftOut } = choose([
      rated(1, 'Night Tide (Tides, #1)', 'Ann Lee'),
      rated(2, 'Night Tide, Part One (Tides, #1: Part 1 of 2)', 'Ann Lee'),
      rated(3, 'Tides Box Set (Tides, #1-3)', 'Ann Lee'),
      rated(4, 'Night Tide: The Official Movie Companion', 'Ann Lee'),
      rated(5, 'Red Tide', 'Ann Lee', {
        shelves: new Map([
          ['erotica', 900],
          ['romance', 800],
        ]),
      }),
      rated(99, 'Lost Tide', 'Ann Lee'),
    ]);
    expect(titles).toEqual(['Night Tide']);
    expect(leftOut).toEqual([
      'rated: part of a volume',
      'rated: several books',
      'rated: about a book or a film',
      'rated: erotica',
      'rated: no work found',
    ]);
  });

  it('may hold several volumes if that is how the book is known', () => {
    const volumes = [
      rated(1, 'Night (Tides, #1)', 'Ann Lee', { ratings: 900 }),
      rated(2, 'Day (Tides, #2)', 'Ann Lee', { ratings: 800 }),
    ];
    // By its name, or because it is read more than its volumes.
    expect(choose([...volumes, rated(3, 'Tides (Tides, #1-2)', 'Ann Lee')]).titles).toContain(
      'Tides',
    );
    // A box that hardly anybody knows as a book.
    const box = rated(3, 'Tides (Tides, #1-2)', 'Ann Lee', { ratings: 40 });
    expect(choose([...volumes, box]).titles).not.toContain('Tides');
    const other = (ratings: number) =>
      rated(3, 'Night and Day (Tides, #1-2)', 'Ann Lee', { ratings });
    expect(choose([...volumes, other(1000)]).titles).toContain('Night and Day');
    expect(choose([...volumes, other(500)]).titles).not.toContain('Night and Day');
  });
});

describe('the others of Open Library', () => {
  const quotas: Quotas = { known: 100, perYear: 2, foreign: 1 };
  /** What a well-known book looks like: the rated ones have many readers, the others few. */
  const examples: Rated[] = Array.from({ length: 30 }, (_, n) => ({
    book: rated(n + 1, `Known ${n}`, `Star ${n}`, { year: 1990 }),
    work: work(1000 + n, `Known ${n}`, `Star ${n}`, { year: 1990, readers: 900, editions: 50 }),
    doubles: [],
  }));
  const poor = examples.map(({ work: { id } }) =>
    work(id + 100, `Poor ${id}`, `Nobody ${id}`, { year: 1990, readers: 25, editions: 1 }),
  );

  function choose(changes: Partial<Sources>, most = quotas) {
    const leftOut = new LeftOut();
    const { works = [], rated: mine = [], refused = new Set(), ...others } = changes;
    const list = chooseMore(
      {
        foreign: [],
        nameOf: ({ name }) => name,
        writers: new Map(),
        thisYear: 2026,
        ...others,
        works: [...works, ...poor, ...examples.map((one) => one.work)],
        rated: [...mine, ...examples],
        refused,
      },
      most,
      leftOut,
    );
    return { list: list.filter(({ work: { title } }) => !title.startsWith('Poor')), leftOut };
  }

  it('fill up the years that the ratings do not have', () => {
    const works = [1, 2, 3, 4].flatMap((n) => [
      work(n, `New ${n}`, `Writer ${n}`, { year: 2024, readers: n * 100 }),
      work(n + 10, `Older ${n}`, `Writer ${n}`, { year: 2015, readers: n * 100 }),
    ]);
    const mine: Rated[] = [
      {
        book: rated(1, 'Older 4', 'Writer 4', { year: 2015 }),
        work: works.find(({ id }) => id === 14)!,
        doubles: [],
      },
    ];
    const { list } = choose({ works, rated: mine });
    // Two of each year, with those that are there already.
    expect(titles(list).sort()).toEqual(['New 3', 'New 4', 'Older 3']);
    expect(new Set(list.map(({ kind }) => kind))).toEqual(new Set(['new']));
  });

  it('are no leaflets of people who have written nothing else', () => {
    const recent = { year: 2024, pages: 9, editions: 1 };
    const works = [
      work(1, 'One Tide Chapter 2', 'Ann Lee', recent),
      work(2, 'Little Tide', 'Jon Reed', {
        ...recent,
        subjects: ['Picture books', 'Juvenile fiction'],
      }),
      work(3, 'A Short Tide', 'Mira Holloway', recent),
      work(4, 'A Long Tide', 'Mira Holloway', { year: 1999 }),
      // Somebody counted wrongly.
      work(5, 'Printed Often', 'Tom Baker', { ...recent, editions: 4 }),
    ];
    const found = titles(choose({ works }, { ...quotas, perYear: 9 }).list);
    expect(found.sort()).toEqual(['A Long Tide', 'A Short Tide', 'Little Tide', 'Printed Often']);
  });

  it('have nothing by those who wrote for National Socialism, and the report names each', () => {
    const works = Array.from({ length: 8 }, (_, n) =>
      work(n + 1, `Rede ${n}`, 'Joseph Goebbels', { readers: 900 }),
    );
    const { list, leftOut } = choose({ works });
    expect(titles(list).filter((title) => title.startsWith('Rede'))).toEqual([]);
    expect(leftOut.titles.get('other: propaganda')).toHaveLength(8);
    expect(leftOut.titles.get('other: propaganda')![0]).toBe('Joseph Goebbels: Rede 0');
  });

  it('are without two single works, and the report names them', () => {
    const { leftOut } = choose({
      works: [work(1, 'Industrial Society and Its Future', 'Theodore Kaczynski')],
    });
    expect(leftOut.titles.get('other: not to be suggested')).toEqual([
      'Theodore Kaczynski: Industrial Society and Its Future',
    ]);
  });

  it('have something that speaks for them and that nobody can make with a few clicks', () => {
    const alone = { editions: 1, readers: 41, read: 14, ratings: 14, year: 2025, goodreads: [1] };
    const { list, leftOut } = choose(
      {
        works: [
          work(1, 'Ontology of Tides', 'Mira Holloway', alone),
          work(2, 'Two Printings', 'Clara Voss', { ...alone, editions: 2 }),
          work(3, 'An Item', 'Paul Rey', { ...alone, wikidata: true }),
          work(4, 'Many Readers', 'Tom Hale', { ...alone, readers: 60 }),
          work(5, 'On the List', 'Ida Berg', { ...alone, subjects: ['New York Times bestseller'] }),
          work(6, 'Some Years Old', 'Leo Marsh', { ...alone, year: 2021 }),
          work(7, 'The Next Novel', 'Nora Lind', alone),
          work(8, 'The Last Novel', 'Nora Lind', { editions: 9, readers: 300, year: 2019 }),
        ],
      },
      { ...quotas, perYear: 9 },
    );
    expect(titles(list)).not.toContain('Ontology of Tides');
    expect(titles(list)).toEqual(
      expect.arrayContaining([
        'Two Printings',
        'An Item',
        'Many Readers',
        'On the List',
        'Some Years Old',
        'The Next Novel',
      ]),
    );
    expect(leftOut.titles.get('other: no evidence')).toEqual(['Mira Holloway: Ontology of Tides']);
  });

  it('are neither there already, nor under the title of a better known book', () => {
    const { list, leftOut } = choose({
      works: [
        work(1, 'The Long Night Tide', 'Ann Lee', { readers: 9000, editions: 80, year: 1990 }),
        work(2, 'The Long Night Tide', 'Quick Reads', { readers: 40, editions: 1, year: 2008 }),
        work(3, 'The long night tide', 'Lee, Ann', { readers: 60, year: 1995 }),
        work(4, 'Another Tide', 'Jon Reed', { year: 1980 }),
        work(5, 'Refused', 'Jon Reed', { year: 1980 }),
      ],
      refused: new Set([5]),
    });
    expect(titles(list).sort()).toEqual(['Another Tide', 'The Long Night Tide']);
    expect(leftOut.count.get('other: a double')).toBe(1);
    expect(leftOut.count.get('other: the title of another book')).toBe(1);
  });

  it('may be in another language, by authors who write in it', () => {
    const writer = (languages: string[], known: number) => ({ name: '', languages, known });
    const foreign = [
      work(1, 'Il trono di ferro', 'George Tide', { languages: ['ita'], readers: 900 }),
      work(2, 'Il mare di notte', 'Gianna Riva', { languages: ['ita'], readers: 40 }),
      work(3, 'La casa sul fiume', 'Rosa Neri', { languages: ['ita'], readers: 30 }),
      work(4, 'Nessuno la conosce', 'Nobody Knows', { languages: ['ita'], readers: 800 }),
      work(5, 'Das Meer bei Nacht', 'Karl Ofen', { languages: ['ger'], readers: 20 }),
    ];
    const keyOf = (name: string) =>
      foreign.find(({ authors }) => authors[0]!.name === name)!.authors[0]!.key;
    const { list } = choose({
      foreign,
      writers: new Map([
        [keyOf('George Tide'), writer(['en'], 90)],
        [keyOf('Gianna Riva'), writer(['it'], 20)],
        [keyOf('Rosa Neri'), writer(['it'], 2)],
        [keyOf('Nobody Knows'), null],
        [keyOf('Karl Ofen'), writer(['de'], 5)],
      ]),
    });
    expect(titles(list)).toEqual(['Il mare di notte', 'Das Meer bei Nacht']);
  });
});

describe('what is said about a book', () => {
  const book = (
    id: number,
    full: string,
    author: string,
    more: Partial<RatedBook> = {},
    of = {},
  ) => ({
    rated: { book: rated(id, full, author, more), work: work(id, full, author, of), doubles: [] },
  });
  const other = (id: number, title: string, author: string, of: Partial<Work> = {}): Chosen => ({
    more: { work: work(id, title, author, of), author, year: 2001, worth: 0.5, kind: 'known' },
  });
  const label = (state: State, id: number, labels: object, more = {}) =>
    state.facts.set(id, { labels, year: null, series: null, ...more });
  const details = (chosen: Chosen[], state = noState()) =>
    detailsOf(chosen, state, { thisYear: 2026, ratingsOf: () => 4 });

  it('has a book once, whatever it is called', () => {
    const state = noState();
    label(state, 1, { en: 'No Longer Here', es: 'Ausente' });
    const chosen = [
      book(1, 'No Longer Here', 'Ann Lee'),
      book(2, 'No longer here', 'Ann Lee'),
      other(3, 'Ausente', 'Ann Lee'),
      other(4, 'Ya no está aquí', 'Jon Reed'),
    ];
    const leftOut = new LeftOut();
    const kept = withoutDoubles(chosen, state, leftOut);
    expect(kept.map((one) => (one.rated ?? one.more).work.id)).toEqual([1]);
    // The readers of both entries count for the one that stays.
    expect(kept[0]!.rated!.doubles.map(({ id }) => id)).toEqual([2]);
    expect(leftOut.count.get('other: a double')).toBe(1);
    expect(leftOut.count.get('other: no English title')).toBe(1);
  });

  it('has no volumes in one where the first of them is better known', () => {
    const chosen = [
      book(1, 'Night (Tides, #1)', 'Ann Lee'),
      book(2, 'The Tides Trilogy', 'Ann Lee'),
      book(3, 'The Harbour Trilogy (The Harbour Trilogy, #1-3)', 'Ann Lee'),
      book(4, 'Dawn (The Harbour Trilogy, #1)', 'Ann Lee'),
      other(5, 'Night Collection #1', 'Ann Lee'),
      other(7, 'The Harbour Trilogy: Dawn, Noon, Dusk', 'Ann Lee'),
      other(8, 'Untitled Harbour #7', 'Ann Lee'),
      other(9, 'Untitled', 'Mira Holloway'),
      other(10, 'Novels', 'Mira Holloway'),
      other(11, 'Untitled', 'Clara Voss'),
      other(6, 'The Tides Trilogy', 'Jon Reed'),
    ];
    const state = noState();
    state.facts.set(10, { labels: { en: 'Three Complete Novels' }, year: 2001, series: null });
    // This one has got its title since.
    state.facts.set(11, { labels: { en: 'Noon' }, year: 2023, series: null });
    const kept = withoutDoubles(chosen, state, new LeftOut());
    expect(kept.map((one) => (one.rated ?? one.more).work.id)).toEqual([1, 3, 4, 11, 6]);
    expect(titleOf(kept[3]!, state)).toBe('Noon');
  });

  it('does not take a handful of pages for a book, unless it is for children', () => {
    const shelf = (name: string) => ({ shelves: new Map([[name, 100]]) });
    const list = details([
      book(1, 'Night', 'Ann Lee', shelf('fantasy'), { pages: 8 }),
      book(2, 'Low', 'Ann Lee', shelf('childrens'), { pages: 14 }),
      book(3, 'High', 'Ann Lee', shelf('fantasy'), { pages: 20 }),
      book(4, 'Spring', 'Ann Lee', shelf('fantasy'), { pages: 5001 }),
    ]);
    expect(list.map(({ pages }) => pages)).toEqual([0, 14, 20, 0]);
  });

  it('drops the unfit title of an edition and not the book, and tells of it', () => {
    const state = noState();
    const edition = (title: string) => ({ title, subtitle: '', cover: 0 });
    state.editions.it.set(1, edition('tgbyg6e5r4t6wsetyq5tv'));
    state.editions.fr.set(1, edition('9137126385'));
    state.editions.de.set(1, edition('Nachtflut'));
    const leftOut = new LeftOut();
    const chosen = [
      {
        rated: {
          book: rated(1, 'Night Tide', 'Ann Lee'),
          work: work(1, 'Night Tide', 'Ann Lee'),
          doubles: [],
        },
      },
    ];
    const [made] = detailsOf(chosen, state, { thisYear: 2026, ratingsOf: () => 4, leftOut });
    expect(made!.titles).toEqual({ de: 'Nachtflut' });
    expect(leftOut.titles.get('titles: not fit')).toEqual([
      'Night Tide: tgbyg6e5r4t6wsetyq5tv',
      'Night Tide: 9137126385',
    ]);
  });

  it('has no further names that are about another book', () => {
    const chosen = (title: string) => [
      {
        rated: {
          book: rated(1, 'Eva Tide', 'Ann Lee'),
          work: work(1, title, 'Ann Lee'),
          doubles: [],
        },
      },
    ];
    const also = (edition: string) => {
      const state = noState();
      state.editions.en.set(1, { title: edition, subtitle: '', cover: 0 });
      return detailsOf(chosen('Eva Tide'), state, { thisYear: 2026, ratingsOf: () => 4 })[0]!.also;
    };
    expect(also('Eva Tide 4')).toEqual([]);
    expect(also('Eva Tide Companion')).toEqual([]);
    expect(also("The Hunter's Moon")).toEqual([]);
    expect(also('The Tide of Eva')).toEqual(['The Tide of Eva']);
    expect(also('La marea')).toEqual(['La marea']);
  });

  it('has those who wrote it as authors, not who read or translated it', () => {
    const names = ['Nora Lind', 'Angela Dawe', 'Jon Reed', '村上 春樹'];
    const [made] = details([book(1, 'Night', names.join(', '), {}, {})]);
    expect(made!.authors).toEqual(['Nora Lind', 'Jon Reed']);
  });

  it('takes no title of an edition that is mash or a translation', () => {
    const words = { areIn: (title: string) => /^(?:Murder Games|Big Tide|Pirates)$/.test(title) };
    const shown = (own: string, edition: string) => {
      const state = noState();
      state.editions.en.set(5, { title: edition, subtitle: '', cover: 0 });
      const one = other(5, own, 'Ann Lee');
      return titleOf({ more: { ...one.more!, words } }, state);
    };
    expect(shown('Big Tide Blasts Off!', 'Bitttttt...tgbyg6e5r4t6wsetyq5tv')).toBe(
      'Big Tide Blasts Off!',
    );
    expect(shown('Murder Games', 'Jeu De Massacres')).toBe('Murder Games');
    expect(shown('Pirates', 'The Rise of Kyoshi')).toBe('The Rise of Kyoshi');
    expect(shown('Ann Lee 2023', 'Out of Nowhere')).toBe('Out of Nowhere');
    expect(shown('Culpa', 'My Fault')).toBe('My Fault');
  });

  it('gives the English title, whatever language a library or the ratings have', () => {
    const state = noState();
    label(state, 1, { en: 'Blood of Trolls' });
    state.editions.en.set(3, { title: 'The devils of the harbour', subtitle: '', cover: 0 });
    const list = details(
      [
        book(1, 'Krew trolli (Saga, #1)', 'Ann Lee', { language: 'pol' }),
        book(2, 'Marea', 'Jon Reed', { language: 'spa' }),
        other(3, 'Los diablos del puerto', 'Clara Voss'),
      ],
      state,
    );
    expect(list.map(({ title }) => title)).toEqual([
      'Blood of Trolls',
      'Marea',
      'The Devils of the Harbour',
    ]);
  });

  it('shows the cover of a translation only where there is no English one', () => {
    const state = noState();
    const inBoth = { languages: ['eng', 'fre'] };
    const covers: [string, string[], number][] = [
      ['La marée de la nuit', ['fre'], 70],
      ['La marée de la nuit', [], 70],
      ['La marée de la nuit', ['fre'], 0],
      ['Tide 4', ['eng', 'fre'], 70],
      ['Tide 5', [], 70],
      ['The Tide of the Night', [], 70],
    ];
    const list = covers.map(([title, languages, cover], at) => {
      const id = at + 1;
      state.covers.set(id + 10, { title, languages });
      state.editions.en.set(id, { title: `Tide ${id}`, subtitle: '', cover });
      return book(id, `Tide ${id}`, 'Ann Lee', {}, { ...inBoth, coverEdition: id + 10 });
    });
    // Its only cover, whatever it is of.
    state.covers.set(17, { title: 'La marée', languages: ['fre'] });
    list.push(book(7, 'Tide 7', 'Ann Lee', {}, { languages: ['fre'], coverEdition: 17 }));
    expect(details(list, state).map(({ cover }) => cover)).toEqual([70, 70, 3, 4, 5, 6, 7]);
  });

  it('keeps titles short, and the finder needs no long ones', () => {
    const [lean, other] = details([
      book(
        1,
        'The Lean Harbour: How Today’s Captains Use Small Boats to Reach Large Ships',
        'Ann Lee',
      ),
      book(2, 'Tides', 'Jon Reed', { original: 'Gezeiten' }, { others: ['Tides: A Story'] }),
    ]);
    expect(lean).toMatchObject({ title: 'The Lean Harbour', also: [] });
    expect([other!.title, other!.also]).toEqual(['Tides', ['Gezeiten']]);
  });

  it('puts all volumes of a series under one name, whoever mentions it', () => {
    const state = noState();
    label(state, 2, {}, { series: { name: 'The Harbour Tales', number: 2 } });
    label(state, 4, {}, { series: { name: 'Le Monde’s 100 Books of the Century', number: 9 } });
    const [first, second, others, none] = details(
      [
        book(1, 'Low Tide (Harbour Tales, #1)', 'Ann Lee'),
        other(2, 'High Tide', 'Ann Lee'),
        book(3, 'Oak (Harbour Tales, #1)', 'Jon Reed'),
        other(4, 'Ash', 'Jon Reed'),
      ],
      state,
    );
    expect(first!.series).toEqual({ ...second!.series!, number: 1 });
    expect(second!.series!.number).toBe(2);
    expect(others!.series!.key).not.toBe(first!.series!.key);
    expect(none!.series).toBeNull();
  });

  it("believes Goodreads' number of a rated book before Open Library's", () => {
    const state = noState();
    const facts = (de: string, en = 'Tide') => ({
      labels: { de, en },
      articles: {},
      year: null,
      series: null,
    });
    state.facts.set(1, facts('Der Film')).set(2, facts('Ebbe')).set(3, facts('Der Hafen'));
    state.ratedFacts.set(7, facts('Nachtflut')).set(14, null);
    const chosen = [
      book(1, 'Night Tide', 'Ann Lee'),
      book(2, 'Low Tide', 'Ann Lee'),
      other(3, 'The Harbour', 'Ann Lee'),
    ];
    const told = withRatedFacts(
      chosen.flatMap((one) => one.rated ?? []),
      state,
    );
    expect(details(chosen, told).map(({ titles }) => titles.de)).toEqual([
      'Nachtflut',
      'Ebbe',
      'Der Hafen',
    ]);
    // An item without any title of the book: the other one is better, if that has one.
    state.ratedFacts.set(7, facts('Der Leuchtturm', 'The Lighthouse'));
    const first = () => withRatedFacts([chosen[0]!.rated!], state).facts.get(1);
    expect(first()).toEqual(facts('Der Film'));
    expect(needsOwnFacts(chosen[0]!.rated!, state)).toBe(true);
    state.facts.set(1, facts('Das Haus', 'The House'));
    expect(first()).toEqual(facts('Der Leuchtturm', 'The Lighthouse'));
    state.facts.set(1, facts('Der Film'));
    // What has been learned stays as it was.
    expect(state.facts.get(1)).toEqual(facts('Der Film'));
  });

  it('fills the gaps of a sparse item from the other one about the same book', () => {
    const state = noState();
    const facts = (labels: object, articles: object = {}) => ({
      labels,
      articles,
      year: null,
      series: null,
    });
    const one = {
      book: rated(1, 'Night Tide', 'Ann Lee'),
      work: work(1, 'Night Tide', 'Ann Lee'),
      doubles: [],
    };
    state.ratedFacts.set(7, facts({ en: 'Night Tide', it: 'Night Tide', de: 'Nachtflut' }));
    state.facts.set(
      1,
      facts({ en: 'Night Tide', it: 'Marea notturna', de: 'Ebbe' }, { fr: 'Marée de nuit' }),
    );
    expect(withRatedFacts([one], state).facts.get(1)).toMatchObject({
      labels: { en: 'Night Tide', it: 'Marea notturna', de: 'Nachtflut' },
      articles: { fr: 'Marée de nuit' },
    });
    expect(needsOwnFacts(one, state)).toBe(true);
    // The first volume of the series is not this book.
    state.facts.set(1, facts({ en: 'Tide', it: 'Marea' }));
    expect(withRatedFacts([one], state).facts.get(1)!.labels.it).toBe('Night Tide');
    state.ratedFacts.set(
      7,
      facts({ en: 'Night Tide', it: 'Marea', de: 'Flut', fr: 'Marée', es: 'Pleamar' }),
    );
    expect(needsOwnFacts(one, state)).toBe(false);
  });

  it('has the titles that somebody has set right, and none where they are all wrong', () => {
    const state = noState();
    label(state, 498776, {
      en: 'Das Urteil',
      es: 'Frank Kafka',
      de: 'Der Urteil',
      it: 'La condanna',
    });
    const [made] = details([book(498776, 'The Judgment', 'Franz Kafka')], state);
    expect(made!.titles).toEqual({ es: 'La condena', it: 'La condanna' });
  });

  it('gives a book what Wikidata says of it at the number of another', () => {
    const state = noState();
    label(state, 2, { en: 'Night Tide', de: 'Nachtflut' }, { year: 1990 });
    label(state, 3, { en: 'The Harbor', de: 'Der Hafen' });
    const chosen = [
      book(1, 'Night Tide', 'Ann Lee'),
      book(2, 'Low Tide', 'Ann Lee'),
      // Nobody else is called so: another spelling.
      book(3, 'The Harbour', 'Ann Lee'),
    ];
    const list = details(chosen, factsInPlace(chosen, state));
    expect(list.map(({ titles }) => titles.de)).toEqual(['Nachtflut', undefined, 'Der Hafen']);
    expect(state.facts.has(1)).toBe(false);
  });

  it('gives nobody a title that two editions have', () => {
    const state = noState();
    state.editions.it.set(1, { title: 'La marea', subtitle: '', cover: 0 });
    state.editions.it.set(2, { title: 'La marea', subtitle: '', cover: 0 });
    state.editions.it.set(3, { title: 'Il porto', subtitle: '', cover: 0 });
    const list = details(
      [
        book(1, 'Low Tide', 'Ann Lee'),
        book(2, 'High Tide', 'Ann Lee'),
        book(3, 'The Harbour', 'Ann Lee'),
      ],
      state,
    );
    expect(list.map(({ titles: { it: italian } }) => italian)).toEqual([
      undefined,
      undefined,
      'Il porto',
    ]);
  });

  it('gives no name to two books of an author, and that of a series only to its first', () => {
    const state = noState();
    label(state, 1, { en: 'Night Tide', it: 'Marea' });
    label(state, 2, { en: 'Low Tide', it: 'Marea bassa' });
    label(state, 3, { en: 'The Harbour', de: 'Gezeiten', fr: 'Marea bassa' });
    label(state, 4, { en: 'The Bay', de: 'Tides' });
    const list = details(
      [
        book(1, 'Night Tide (Marea, #1)', 'Ann Lee'),
        book(2, 'Low Tide (Tides, #2)', 'Ann Lee', { original: 'Gezeiten' }),
        book(3, 'The Harbour', 'Ann Lee, Jon Reed'),
        book(4, 'The Bay (Tides, #4)', 'Ann Lee'),
      ],
      state,
    );
    expect(list.map(({ titles, also }) => [titles, also])).toEqual([
      [{ it: 'Marea' }, []],
      [{}, []],
      // Wikidata says whose this one is.
      [{ de: 'Gezeiten' }, []],
      [{}, []],
    ]);
  });

  it('knows an author’s book from the one drawn from it', () => {
    const list = details([
      book(1, 'Night Tide', 'Ann Lee'),
      book(
        2,
        'Night Tide: The Graphic Novel by a Friend',
        'Jon Reed, Ann Lee',
        {},
        { others: ['Night Tide'] },
      ),
    ]);
    expect(list.map(({ title }) => title)).toEqual([
      'Night Tide',
      'Night Tide: The Graphic Novel by a Friend',
    ]);
  });
});
