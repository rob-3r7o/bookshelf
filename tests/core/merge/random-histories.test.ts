// Two libraries that grow apart at random are merged: nothing is lost, no copy disappears, and
// merging again changes nothing. A failure names its seed.
import { expect, it } from 'vitest';
import { runAtOnce } from '../../../src/core/helpers/in-slices';
import { matchBooks, answer, type Answers } from '../../../src/core/helpers/merge/match-books';
import { planMerge, type MergePlan } from '../../../src/core/helpers/merge/merge-library';
import type { GoalSide } from '../../../src/core/helpers/merge/merge-goals';
import { TAG_SEPARATOR, type Book } from '../../../src/model/book';
import type { BookStatus } from '../../../src/core/constants/enums/book-status';
import { DartDateTime } from '../../../src/model/dart-date-time';
import {
  book,
  day,
  hasEach,
  isbn,
  progress,
  quote,
  random,
  readings,
  uuid,
  type Random,
} from './books';

const TITLES = ['Dune', 'dune', 'Emma', ''];
const AUTHORS = ['Herbert', 'Austen', ''];
const READ = ['1-', '1-5', '1-6', '3-', '-5'];

function randomBook(r: Random, n: number): Book {
  return book({
    uuid: r.chance(0.7) ? uuid(n) : null,
    title: r.pick(TITLES),
    author: r.pick(AUTHORS),
    isbn: r.pick([null, null, isbn(1), isbn(2)]),
    changed: 1 + r.below(4),
    dateAdded: r.chance(0.1) ? DartDateTime.fromEpochMs(0) : day(1 + r.below(3)),
  });
}

function edited(r: Random, b: Book): Book {
  const changes = [
    () => ({ notes: r.pick([null, 'x', 'y', 'z']) }),
    () => ({ title: r.pick(TITLES) }),
    () => ({ isbn: r.pick([null, isbn(1), isbn(2)]) }),
    () => ({ rating: r.pick([null, 0, 30, 40]) }),
    () => ({ status: r.below(4) as BookStatus }),
    () => ({ series: r.pick([null, 'S', 'T']), seriesNumber: r.pick([null, 1, 2]) }),
    () => ({ tags: [r.pick(['a', 'b', 'c']), ...b.tagList].join(TAG_SEPARATOR) }),
    () => ({ tags: null }),
    () => ({ readings: readings(r.pick(READ), r.pick(READ)) }),
    () => ({ quotes: [...b.quotes, quote(r.pick(['p', 'q']), r.pick([null, 1, 2]))] }),
    () => ({
      progress: progress(
        ...[1, 2, 3, 4]
          .filter(() => r.chance(0.5))
          .map((d) => `${d}:${r.pick(['10', '20', 'end'])}`),
      ),
    }),
    () => ({ hasCover: !b.hasCover }),
    () => ({ deleted: !b.deleted }),
    () => ({ favourite: !b.favourite }),
  ];
  return b.copyWith({
    ...r.pick(changes)(),
    ...(r.chance(0.7) ? { dateModified: day(1 + r.below(9)) } : {}),
  });
}

function grow(r: Random, books: readonly Book[], firstNew: number): Book[] {
  let out = [...books];
  for (let step = r.below(12); step > 0; step--) {
    const at = r.below(out.length);
    if (r.chance(0.15) || out.length === 0) out.push(randomBook(r, firstNew + out.length));
    else if (r.below(10) === 0) out = out.filter((_, i) => i !== at);
    // Another app gave it another uuid, or none.
    else if (r.chance(0.1))
      out[at] = out[at]!.copyWith({ uuid: r.pick([null, uuid(firstNew + 50 + step)]) });
    else out[at] = edited(r, out[at]!);
  }
  // The database has every uuid once.
  const seen = new Set<string>();
  return out.map((b) => {
    const twice = b.uuid !== null && seen.has(b.uuid);
    if (b.uuid !== null) seen.add(b.uuid);
    return twice ? b.copyWith({ uuid: null }) : b;
  });
}

const goalsOf = (r: Random) =>
  r.pick([null, '{"year":2026,"books":3,"pages":null}', '{"year":2026,"books":4,"pages":9}']);

let given = 0;
/** What the database makes of a plan: numbers and uuids for the new books. */
function apply(library: readonly Book[], plan: MergePlan): Book[] {
  const changed = new Map(plan.changed.map((c) => [c.mine, c.book]));
  return [
    ...library.map((b) => changed.get(b) ?? b),
    ...plan.added.map(({ book: b }) =>
      b.copyWith({ id: 10_000 + ++given, uuid: b.uuid ?? uuid(1_000_000 + given) }),
    ),
  ];
}

const same = (a: string | number | null, b: string | number | null) =>
  (a || null) === (b || null) || String(a).trim() === String(b).trim();
/** Every value of `source` is in `result`, shown or as another version. */
function expectNothingLost(source: Book, result: Book, where: string) {
  const row = result.toRow();
  for (const [column, value] of Object.entries(source.toRow())) {
    if (/^(id|uuid|has_cover|deleted|favourite|blur_hash|tags|readings|date_.*)$/.test(column))
      continue;
    if (/^bs_(progress|quotes|versions)$/.test(column) || value === null || value === '') continue;
    if (value === 0 && column !== 'status') continue;
    if (column === 'bs_series_number' && source.series === null) continue;
    const kept =
      same(value, row[column] ?? null) ||
      result.versions.some((v) => column in v.values && same(value, v.values[column] ?? null));
    expect(kept, `${where} ${column} ${value}`).toBe(true);
  }
  for (const tag of source.tagList) expect(result.tagList, where).toContain(tag);
  for (const q of source.quotes)
    expect(
      result.quotes.some((k) => k.text === q.text && (q.page === null || k.page === q.page)),
      `${where} quote ${q.text} ${q.page}`,
    ).toBe(true);
  expect(hasEach(result.readings, source.readings), `${where} readings`).toBe(true);
  let found = 0;
  for (const entry of result.progress) {
    const wanted = source.progress[found];
    if (wanted && JSON.stringify(wanted) === JSON.stringify(entry)) found++;
  }
  expect(found, `${where} progress`).toBe(source.progress.length);
  for (const version of source.versions)
    for (const [column, value] of Object.entries(version.values))
      expect(
        same(value, row[column] ?? null) ||
          result.versions.some((v) => same(value, v.values[column] ?? null)),
        `${where} version ${column}`,
      ).toBe(true);
  if (source.hasCover) expect(result.hasCover, where).toBe(true);
}

function run(seed: number) {
  const r = random(seed);
  const where = `seed ${seed}:`;
  const start = Array.from({ length: r.below(6) }, (_, i) => randomBook(r, i));
  const first = grow(r, start, 100).map((b, i) =>
    b.copyWith({ id: i + 1, uuid: b.uuid ?? uuid(500 + i) }),
  );
  let library = first;
  // Several backups in a row: the second one meets the other versions of the first.
  for (let round = 0; round < 2; round++) {
    const backup = grow(r, r.chance(0.5) ? start : library, 200 + 100 * round).map((b, i) =>
      b.copyWith({ id: i + 1 }),
    );
    const goals = { mine: goalsOf(r), theirs: goalsOf(r) };
    const matches = runAtOnce(matchBooks(library, backup));
    let answers: Answers = matches.suggested;
    for (const { book: b, candidates } of matches.questions)
      if (r.chance(0.5)) answers = answer(answers, b, r.pick([null, ...candidates])).answers;
    const prefer = r.pick<GoalSide>(['mine', 'theirs']);
    const plan = planMerge(matches, { answers, goals: prefer }, goals, Date.UTC(2026, 5, 1));
    const after = apply(library, plan);

    // An ISBN that each side has once names one book, unless the uuid says otherwise.
    const uuidsOf = (books: readonly Book[]) => new Set(books.map((b) => b.uuid));
    const [here, there] = [uuidsOf(library), uuidsOf(backup)];
    for (const number of [isbn(1), isbn(2)]) {
      const [own, its] = [library, backup].map((books) =>
        books.filter((b) => b.isbn === number || b.versions.some((v) => v.values.isbn === number)),
      );
      if (own!.length !== 1 || its!.length !== 1) continue;
      const [mine, source] = [own![0]!, its![0]!];
      if (mine.isbn !== number || source.isbn !== number) continue; // only an other version
      if (there.has(mine.uuid) || (source.uuid !== null && here.has(source.uuid))) continue;
      expect(matches.sure.get(source), `${where} ISBN`).toBe(mine);
    }

    // Every book is one of these, once; a book of the library is the same as one book at most.
    const matched = [...plan.changed.map((c) => c.mine), ...plan.equal];
    expect(new Set(matched).size, where).toBe(matched.length);
    expect(matched.length + plan.added.length, where).toBe(backup.length);
    expect(after.length, where).toBe(library.length + plan.added.length);
    library.forEach((b, i) => expectNothingLost(b, after[i]!, `${where} library book ${i}`));
    for (const c of plan.changed) expectNothingLost(c.source, c.book, `${where} backup book`);
    for (const a of plan.added) expectNothingLost(a.source, a.book, `${where} new book`);
    for (const mine of plan.equal) {
      const source = [...matches.sure, ...answers].find(([, its]) => its === mine)![0];
      expectNothingLost(source, mine, `${where} equal book`);
    }

    const again = runAtOnce(matchBooks(after, backup));
    expect(again.questions, `${where} asks again`).toEqual([]);
    const second = planMerge(
      again,
      { answers: new Map(), goals: 'mine' },
      { mine: plan.goals.raw, theirs: goals.theirs },
      Date.UTC(2026, 6, 1),
    );
    expect(second.empty, `${where} changes something again`).toBe(true);
    library = after;
  }
}

it('loses nothing and does nothing twice', () => {
  for (let seed = 1; seed <= 4000; seed++) run(seed);
}, 30_000);
