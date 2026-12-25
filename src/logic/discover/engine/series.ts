// Which volume of a series is the next one for the reader, and which are not to be suggested yet.
import { BookStatus } from '../../../core/constants/enums/book-status.ts';
import { titleKey } from '../../../model/discover/text-key.ts';
import type { OwnBook } from '../contract.ts';
import type { Books, LaterVolume } from './books.ts';
import { HIDDEN, OWN, TRASHED, type Library } from './library.ts';
import { sharesName, volumesInTitle } from './volumes.ts';

export interface NextVolume {
  readonly id: number;
  /** As the library calls it, else the catalogue. */
  readonly name: string;
  readonly number: number;
  /** What the reader thinks of the series so far. */
  readonly value: number;
  readonly reading: boolean;
  /** The last day a volume was finished; empty when that is not known. */
  readonly last: string;
}

export interface Series {
  /** The next volumes of the series the reader has begun and likes. */
  readonly next: readonly NextVolume[];
  /**
   * Whether a volume can be suggested: the first of a series that is not begun, and what follows
   * the last volume read. A volume with more readers than the first is one that people begin with,
   * such as "The Da Vinci Code", the second with its hero. Of a series that only the chart knows,
   * the later ones for who has read or begun an earlier one.
   */
  mayRead(id: number): boolean;
  /** Whether the reader has read or begun a volume of its series. */
  isBegun(id: number): boolean;
  /** The library's name and number of the series, for a book that belongs to one. */
  nameOf(id: number): { name: string; number: number } | null;
}

/**
 * What a volume says that the reader did not like. Three stars from somebody who gives many say
 * slightly less than nothing: that alone does not end a series.
 */
const DISLIKED = -0.15;

interface Begun {
  /** The highest volume that was read, or is being read. */
  reached: number;
  /** Volumes of the library, on any list. */
  have: Set<number>;
  values: { number: number; value: number }[];
  reading: boolean;
  last: string;
  name: string | null;
}

export function followSeries(books: Books, library: Library): Series {
  const { data, seriesOf, numberOf, volumes } = books.index;
  const states = new Map<number, Begun>();
  const stateOf = (series: number): Begun => {
    let state = states.get(series);
    if (state === undefined)
      states.set(
        series,
        (state = {
          reached: -1,
          have: new Set(),
          values: [],
          reading: false,
          last: '',
          name: null,
        }),
      );
    return state;
  };

  /** The catalogue's series for a name the library uses. */
  const byName = new Map<string, number>();
  const add = (own: OwnBook, series: number, number: number) => {
    const state = stateOf(series);
    state.have.add(number);
    if (own.series !== null) state.name ??= own.series;
    if (own.status === BookStatus.forLater) return;
    state.reached = Math.max(state.reached, number);
    state.values.push({ number, value: library.values.get(own.id)! });
    state.reading ||= own.status === BookStatus.inProgress;
    if (own.finished !== null && own.finished > state.last) state.last = own.finished;
  };
  const unknown: OwnBook[] = [];
  for (const own of library.reader.books) {
    const [at] = library.numbers.get(own.id)!;
    const ids = library.sets.get(own.id) ?? (at === undefined || at >= books.known ? [] : [at]);
    const volumesOfOne = ids.filter((id) => seriesOf[id]! >= 0);
    if (volumesOfOne.length > 0) {
      for (const id of volumesOfOne) add(own, seriesOf[id]!, numberOf[id]!);
      if (own.series !== null) byName.set(titleKey(own.series), seriesOf[volumesOfOne[0]!]!);
    } else if (own.series !== null && own.seriesNumber !== null) unknown.push(own);
  }
  if (unknown.length > 0) {
    // A volume the catalogue does not know, of a series it does: the same name and author.
    const names = new Map<string, number[]>();
    data.series.forEach((name, series) => {
      const key = titleKey(name);
      names.set(key, [...(names.get(key) ?? []), series]);
    });
    for (const own of unknown) {
      const key = titleKey(own.series!);
      const authors = library.authors.get(own.id)!;
      const series =
        byName.get(key) ??
        names
          .get(key)
          ?.find((each) =>
            volumes[each]!.some((id) => books.authorsAt(id).some((a) => authors.includes(a))),
          );
      if (series !== undefined) add(own, series, own.seriesNumber!);
    }
  }

  const { taken } = library;
  const isGone = (id: number) => (taken[id]! & (HIDDEN | TRASHED)) !== 0 && !(taken[id]! & OWN);
  const firstOf = (series: number) => volumes[series]!.find((id) => numberOf[id] === 1);
  /** A volume that is read more than the first one. */
  const isWayIn = (id: number): boolean => {
    const first = firstOf(seriesOf[id]!);
    return first !== undefined && books.readers[id]! > books.readers[first]!;
  };
  /** Below 0 for a series the reader gave up or did not like in the end. */
  const opinionOf = ({ values, reached }: Begun): number => {
    const last = values.filter(({ number }) => number === reached);
    const latest = last.reduce((sum, { value }) => sum + value, 0) / last.length;
    const all = values.reduce((sum, { value }) => sum + value, 0) / values.length;
    return latest < DISLIKED ? latest : (latest + all) / 2;
  };

  const follows = (state: Begun, number: number) =>
    number > state.reached && number <= Math.floor(state.reached) + 1;
  /** Whether the reader has begun an earlier volume of a series that the catalogue does not have. */
  const hasEarlier = ({ names, number }: LaterVolume, authors: readonly number[]): boolean =>
    library.reader.books.some((own) => {
      if (own.status === BookStatus.forLater) return false;
      if (!library.authors.get(own.id)!.some((author) => authors.includes(author))) return false;
      if (own.series !== null && own.seriesNumber !== null && names.includes(titleKey(own.series)))
        return own.seriesNumber < number;
      // The first one often has the name of the series and no number.
      if (names.includes(titleKey(own.title))) return true;
      return volumesInTitle(own.title, false).volumes.some(
        (volume) => volume.number < number && sharesName(volume.names, names),
      );
    });

  const mayRead = (id: number): boolean => {
    if (id >= books.known) {
      const volume = books.laterVolumeAt(id);
      if (volume === null) return true;
      if (volume.series < 0) return hasEarlier(volume, books.authorsAt(id));
      const state = states.get(volume.series);
      return state !== undefined && opinionOf(state) >= 0 && follows(state, volume.number);
    }
    const series = seriesOf[id]!;
    if (series < 0) return true;
    const number = numberOf[id]!;
    const state = states.get(series);
    if (state === undefined || state.reached < 0)
      return number === 1 ? true : isWayIn(id) && !isGone(firstOf(series)!);
    if (opinionOf(state) < 0) return false;
    return follows(state, number) || isWayIn(id);
  };

  const next: NextVolume[] = [];
  for (const [series, state] of states) {
    if (state.reached < 0) continue;
    const value = opinionOf(state);
    if (value <= 0) continue;
    const wanted = Math.floor(state.reached) + 1;
    const all = volumes[series]!;
    const isAfter = (number: number) => number > state.reached;
    let id = all.find((each) => numberOf[each] === wanted);
    // Nothing follows: the first one that was left out.
    if (id === undefined && ![...state.have, ...all.map((v) => numberOf[v]!)].some(isAfter))
      id = all.find((each) => {
        const number = numberOf[each]!;
        return number >= 1 && Number.isInteger(number) && !state.have.has(number);
      });
    if (id === undefined || state.have.has(numberOf[id]!) || taken[id] !== 0) continue;
    next.push({
      id,
      name: state.name ?? data.series[series]!,
      number: numberOf[id]!,
      value,
      reading: state.reading,
      last: state.last,
    });
  }
  // What is being read first, then what was finished last, then what was liked best.
  next.sort(
    (a, b) =>
      Number(b.reading) - Number(a.reading) ||
      (a.last < b.last ? 1 : a.last > b.last ? -1 : 0) ||
      b.value - a.value ||
      a.id - b.id,
  );
  return {
    next,
    mayRead,
    isBegun: (id) => (states.get(seriesOf[id]!)?.reached ?? -1) >= 0,
    nameOf(id) {
      const own = library.copies.get(id);
      if (own?.series && own.seriesNumber !== null && library.numbers.get(own.id)!.includes(id))
        return { name: own.series, number: own.seriesNumber };
      const series = id < books.known ? seriesOf[id]! : -1;
      if (series < 0) return null;
      return { name: states.get(series)?.name ?? data.series[series]!, number: numberOf[id]! };
    },
  };
}
