import { describe, expect, test } from 'vitest';
import { runAtOnce } from '../../../src/core/helpers/in-slices';
import { addUnsent, likelyBase, mergeCopies } from '../../../src/logic/sync/merge-copies';
import {
  canonicalBook,
  canonicalText,
  type LibraryContent,
} from '../../../src/logic/sync/online-copy';
import type { Book } from '../../../src/model/book';
import { Reading } from '../../../src/model/reading';
import { YearlyChallenge } from '../../../src/model/yearly-challenge';
import { book, progress, uuid } from '../../core/merge/books';

const NOW = 5000;
const copy = (books: Book[] = [], gone: [string, number][] = []): LibraryContent => ({
  books,
  goals: [],
  gone: new Map(gone),
});
const merge = (base: LibraryContent, mine: Book[], theirs: LibraryContent) =>
  runAtOnce(mergeCopies(base, { books: mine, goals: [] }, theirs, NOW));
const dune = () => book({ uuid: uuid(1), title: 'Dune' });
const edited = (notes: string, changed = 2) =>
  book({ uuid: uuid(1), title: 'Dune', notes, changed });

describe('one book', () => {
  test('changed online: taken as it is, with the id and the cover of here', () => {
    const mine = dune().copyWith({ hasCover: true, blurHash: 'h' });
    const result = merge(copy([dune()]), [mine], copy([edited('new')]));
    expect(result.changed).toHaveLength(1);
    expect(result.changed[0]).toMatchObject({
      id: mine.id,
      hasCover: true,
      blurHash: 'h',
      notes: 'new',
    });
  });

  test('a field emptied online is emptied here', () => {
    const result = merge(copy([edited('a')]), [edited('a')], copy([dune()]));
    expect(result.content.books[0]!.notes).toBeNull();
  });

  test('changed here: nothing to write, but something to send', () => {
    const result = merge(copy([dune()]), [edited('new')], copy([dune()]));
    expect([result.added, result.changed, result.removed]).toEqual([[], [], []]);
    expect(result.content.books[0]!.notes).toBe('new');
  });

  test('different fields changed on both sides: both count', () => {
    const theirs = book({ uuid: uuid(1), title: 'Dune', pages: 400, changed: 3 });
    const result = merge(copy([dune()]), [edited('mine')], copy([theirs]));
    expect(result.content.books[0]).toMatchObject({ notes: 'mine', pages: 400 });
  });

  test('the same field changed on both sides: the later is shown, the other kept', () => {
    const result = merge(copy([dune()]), [edited('mine', 2)], copy([edited('theirs', 3)]));
    const [only] = result.content.books;
    expect(only!.notes).toBe('theirs');
    expect(only!.versions.map((v) => v.values)).toEqual([{ notes: 'mine' }]);
  });

  test('deleted for good online: goes here, unless it was changed here', () => {
    const gone = copy([], [[uuid(1), 1]]);
    const same = merge(copy([dune()]), [dune()], gone);
    expect(same.removed).toHaveLength(1);
    expect(same.leaving).toHaveLength(1);
    expect([...same.content.gone.keys()]).toEqual([uuid(1)]);
    for (const base of [copy([dune()]), copy()]) {
      const changed = merge(base, [edited('mine')], gone);
      expect(changed.removed).toEqual([]);
      expect(changed.content.books[0]).toMatchObject({ deleted: true, notes: 'mine' });
      expect(changed.content.gone.size).toBe(0);
    }
  });

  test('deleted for good here: goes online, unless it was changed there', () => {
    const same = merge(copy([dune()]), [], copy([dune()]));
    expect(same.content.books).toEqual([]);
    expect([...same.content.gone]).toEqual([[uuid(1), NOW]]);
    const changed = merge(copy([dune()]), [], copy([edited('theirs')]));
    expect(changed.added[0]).toMatchObject({ deleted: true, notes: 'theirs' });
    expect(changed.content.gone.size).toBe(0);
  });

  test('new on either side is new on both; missing online without a marker is not deleted', () => {
    const other = book({ uuid: uuid(2), title: 'Emma' });
    const result = merge(copy(), [dune()], copy([other]));
    expect(result.content.books.map((b) => b.title)).toEqual(['Dune', 'Emma']);
    expect(merge(copy([dune()]), [dune()], copy()).content.books).toHaveLength(1);
  });

  test('put in the trash online: it leaves the shelves, and is counted', () => {
    const result = merge(copy([dune()]), [dune()], copy([dune().copyWith({ deleted: true })]));
    expect(result.leaving).toHaveLength(1);
    expect(result.removed).toEqual([]);
  });
});

describe('goals', () => {
  const goals = (
    base: YearlyChallenge[],
    mine: YearlyChallenge[],
    theirs: YearlyChallenge[],
    prefer?: 'mine' | 'theirs',
  ) =>
    runAtOnce(
      mergeCopies(
        { ...copy(), goals: base },
        { books: [], goals: mine },
        { ...copy(), goals: theirs },
        NOW,
        prefer,
      ),
    );
  const year = (books: number | null, pages: number | null = null) =>
    new YearlyChallenge(2026, books, pages);

  test('each target by itself, and taking one away is a change', () => {
    expect(goals([year(5, 9)], [year(6, 9)], [year(5, 10)]).content.goals).toEqual([year(6, 10)]);
    expect(goals([year(5, 9)], [year(null, 9)], [year(5, 9)]).content.goals).toEqual([
      year(null, 9),
    ]);
    expect(goals([year(5)], [], [year(5)]).content.goals).toEqual([]);
    expect(goals([year(5)], [year(5)], []).content.goals).toEqual([]);
  });

  test('two different ones are asked about, as they would become', () => {
    const asked = goals([year(5, 9)], [year(6, 9)], [year(7, 10)]);
    expect(asked.goalQuestions).toEqual([{ year: 2026, mine: year(6, 10), theirs: year(7, 10) }]);
    expect(asked.content.goals).toEqual([year(7, 10)]);
    const answered = goals([year(5, 9)], [year(6, 9)], [year(7, 10)], 'mine');
    expect(answered.content.goals).toEqual([year(6, 10)]);
  });
});

// Several devices that change things and exchange them, in any order.
describe('random histories', () => {
  /** Small and repeatable (mulberry32). */
  const random = (seed: number) => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };

  test('all devices end with the same library, and then nothing more is sent', async () => {
    for (let seed = 1; seed <= 150; seed++) {
      const next = random(seed);
      const below = (n: number) => Math.floor(next() * n);
      let online = { number: 0, content: copy() };
      const devices = Array.from({ length: 2 + below(3) }, () => ({
        books: [] as Book[],
        goals: [] as YearlyChallenge[],
        base: copy(),
      }));
      type Device = (typeof devices)[number];
      let made = 0;
      let clock = 1;
      const deleted = new Set<string>();
      const created = new Set<string>();

      /** False when the copy online already says the same. */
      const exchange = async (device: Device) => {
        const result = runAtOnce(mergeCopies(device.base, device, online.content, clock));
        device.books = [...result.content.books];
        device.goals = [...result.content.goals];
        const [mine, theirs] = await Promise.all([
          canonicalText(result.content),
          canonicalText(online.content),
        ]);
        device.base = result.content;
        if (mine === theirs) return false;
        online = { number: online.number + 1, content: result.content };
        return true;
      };
      const change = (device: Device) => {
        clock++;
        const at = below(device.books.length);
        const one = device.books[at];
        const what = below(7);
        if (what === 0 || !one) {
          const id = uuid(++made);
          created.add(id);
          device.books = [...device.books, book({ uuid: id, title: `B${made}`, changed: 1 })];
          return;
        }
        if (what === 1) {
          deleted.add(one.uuid!);
          device.books = device.books.filter((b) => b !== one);
          return;
        }
        if (what === 2) {
          device.goals = below(4) ? [new YearlyChallenge(2026, below(5), null)] : [];
          return;
        }
        const edit = [
          { notes: below(4) ? `n${clock}` : null },
          { rating: 1 + below(50) },
          { deleted: !one.deleted },
          { tags: ['a', 'b', 'c'].slice(below(3)).join('|||||') },
        ][what - 3]!;
        // Wrong clocks: the date says little about what came first.
        const dated = book({ changed: 1 + below(28) }).dateModified;
        device.books = device.books.map((b) =>
          b === one ? b.copyWith({ ...edit, dateModified: dated }) : b,
        );
      };

      for (let step = 0; step < 40; step++) {
        const device = devices[below(devices.length)]!;
        if (below(3)) change(device);
        else await exchange(device);
      }
      for (let round = 0; round < 2; round++) for (const device of devices) await exchange(device);
      const idle: boolean[] = [];
      for (const device of devices) idle.push(await exchange(device));
      expect(idle, `seed ${seed}`).toEqual(devices.map(() => false));
      const texts = devices.map(({ books }) => books.map(canonicalBook).sort());
      for (const text of texts) expect(text, `seed ${seed}`).toEqual(texts[0]);
      // Only what somebody deleted for good may be missing.
      const left = new Set(devices[0]!.books.map((b) => b.uuid!));
      for (const id of created)
        expect(left.has(id) || deleted.has(id), `seed ${seed}: ${id} is lost`).toBe(true);
      for (const id of online.content.gone.keys()) expect(left.has(id)).toBe(false);
    }
  });
});

describe('unsent changes added to a library that took the place of the one online', () => {
  const add = (base: LibraryContent, mine: Book[], theirs: LibraryContent) =>
    runAtOnce(addUnsent(base, { books: mine, goals: [] }, theirs, NOW)).content;
  const read = (times: number) => dune().copyWith({ readings: Array(times).fill(reading) });
  const reading = Reading.fromString('||60000');

  test('a long history: what was taken out here is not taken out of the new library', () => {
    // 26 days with 42 marks each, which are more than a million pairs, and one with a repeated mark.
    const long = Array.from(
      { length: 26 * 42 },
      (_, i) => `${1 + Math.floor(i / 42)}:${1 + (i % 42)}`,
    );
    const last = (...pages: number[]) => pages.map((page) => `27:${page}`);
    const having = (...entries: string[]) => dune().copyWith({ progress: progress(...entries) });
    const all = having('1:99', ...long, '26:99', ...last(10, 20, 20, 10, 40));
    const here = having(...long, ...last(20, 20, 10)).copyWith({ publisher: 'typed here' });
    const { books } = add(copy([all]), [here], copy([all]));
    expect(books[0]!.progress).toEqual(all.progress);
  });

  test('more marks on one day than can be compared: none is lost', () => {
    const day = (from: number) =>
      dune().copyWith({
        progress: progress(
          ...Array.from({ length: 1100 }, (_, i) => `1:${1 + ((i * 7 + from) % 5)}`),
        ),
      });
    const mine = day(3).copyWith({ publisher: 'typed here' });
    const { books } = add(copy([day(0)]), [mine], copy([day(0)]));
    expect(books[0]!.progress.length).toBeGreaterThanOrEqual(1100);
  });

  test('one of two equal readings taken out here: the new library keeps both', () => {
    const { books } = add(copy([read(2)]), [read(1)], copy([read(2)]));
    expect(books[0]!.readings).toHaveLength(2);
  });

  test.each([
    [
      [10, 20, 20, 10],
      [20, 20, 10],
    ],
    [
      [20, 10, 20, 10],
      [10, 20, 10],
    ],
    [
      [10, 20, 10, 30, 10],
      [10, 30, 10],
    ],
  ])('progress of one day: %j, here %j: the new library keeps its own', (all, here) => {
    const day = (pages: number[]) =>
      dune().copyWith({ progress: progress(...pages.map((page) => `1:${page}`)) });
    const mine = day(here).copyWith({ publisher: 'typed here' });
    const { books } = add(copy([day(all)]), [mine], copy([day(all)]));
    expect(day(all).progress).toHaveLength(all.length);
    expect(books[0]!.progress).toEqual(day(all).progress);
    expect(books[0]!.publisher).toBe('typed here');
  });

  test('a marker keeps its date', () => {
    const { gone } = add(copy([dune()]), [dune()], copy([], [[uuid(1), 7]]));
    expect([...gone]).toEqual([[uuid(1), 7]]);
  });

  test('a book that is not in it leaves no marker there; its own markers stay', () => {
    const other = book({ uuid: uuid(2), title: 'Ubik' });
    const { books, gone } = add(copy([dune()]), [dune(), other], copy([], [[uuid(3), 7]]));
    expect(books.map((x) => x.title)).toEqual(['Ubik']);
    expect([...gone]).toEqual([[uuid(3), 7]]);
  });
});

describe('goals, when nobody knows whether the last save was taken', () => {
  const goals = (books: number | null): LibraryContent => ({
    ...copy(),
    goals: books === null ? [] : [new YearlyChallenge(2026, books, null)],
  });
  // before, sent, online, here: asked, and the goal without an answer.
  test.each([
    ['taken, changed back here', 1, 2, 2, 1, false, 1],
    ['not taken', 1, 2, 1, 2, false, 2],
    ['changed elsewhere, changed back here', 1, 2, 3, 1, true, 3],
    ['changed elsewhere, as it was sent here', 1, 2, 3, 2, true, 3],
    ['not changed by the save', 1, 1, 3, 1, false, 3],
  ])('%s', (_name, before, sent, online, here, asked, result) => {
    const mine = goals(here);
    const base = runAtOnce(likelyBase(goals(before), goals(sent), goals(online), mine));
    const merged = runAtOnce(mergeCopies(base, mine, goals(online), NOW));
    expect(merged.goalQuestions).toHaveLength(asked ? 1 : 0);
    expect(merged.content.goals[0]!.books).toBe(result);
  });
});
