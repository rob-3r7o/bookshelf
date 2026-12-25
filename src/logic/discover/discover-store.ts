// What the pages of Discover are drawn from (plans/phase-10.md contract 5): gets the files of the
// data site, follows the library and passes the questions of the pages on to the engine. Loaded
// with the pages, so nothing of it is in the app's first script. No Dart counterpart.
import { createStore, type StoreApi } from 'zustand/vanilla';
import type { Library } from '../../core/helpers/backup/backup-general';
import { chartCountryFor, isChartCountry, type ChartCountry } from '../../model/discover/countries';
import { trashedBooks } from '../../resources/trashed-books';
import type { LibraryState } from '../cubit/book-cubit';
import type { LanguageState } from '../language-store';
import type { DataDates, DataFile, DiscoverEngine, DiscoverState, Reader } from './contract';
import { createDataFiles, type DataFiles } from './data-files';
import type { DiscoverPrefsState } from './discover-prefs';
import { createDiscoverEngine } from './engine-client';
import { dayOf, ownBooksOf, sameReader } from './own-books';

/** The data site is asked for something newer at most so often. */
export const LOOK_EVERY_MS = 3 * 3600_000;
/** The engine lives on for so long after the last page has closed: reading the catalogue takes a while. */
export const END_AFTER_MS = 3 * 60_000;
/** Changes that follow each other are passed on together, and after a pause. */
const SOON_MS = 30;
const PAUSE_MS = 500;

export interface DiscoverDeps {
  library: Pick<StoreApi<LibraryState>, 'getState' | 'subscribe'>;
  prefs: Pick<StoreApi<DiscoverPrefsState>, 'getState' | 'subscribe'>;
  language: Pick<StoreApi<LanguageState>, 'getState' | 'subscribe'>;
  /** The books in the trash. */
  trashed: () => Promise<Reader['trashed']>;
  files?: DataFiles;
  /** `onCrash` is called when the engine is of no use any more. */
  createEngine?: (onCrash: () => void) => DiscoverEngine;
  now?: () => number;
  browserLanguages?: () => readonly string[];
  /** Calls `listener` when the page is looked at again or the connection is back. */
  onReturn?: (listener: () => void) => () => void;
}

const NO_DATES: DataDates = { catalogue: null, charts: null, trending: null };

/** An engine and what it was given. */
interface Session {
  readonly engine: DiscoverEngine;
  /** The files it has, with the time the site was last asked for a newer one. */
  readonly has: Map<DataFile['kind'], number>;
  /** The reader it was told of. */
  told: Reader | null;
  /** Resolves when questions have an answer: everything on the device is read, or there is nothing. */
  ready: Promise<void>;
  answered: boolean;
  /** The catalogue is on the device, so that this engine can be ended. */
  isKept: boolean;
}

function returnsOfPage(listener: () => void): () => void {
  if (typeof document === 'undefined') return () => undefined;
  const onVisible = () => {
    if (document.visibilityState === 'visible') listener();
  };
  document.addEventListener('visibilitychange', onVisible);
  globalThis.addEventListener('online', listener);
  return () => {
    document.removeEventListener('visibilitychange', onVisible);
    globalThis.removeEventListener('online', listener);
  };
}

const untilMidnight = (now: number): number => {
  const midnight = new Date(now);
  midnight.setHours(24, 0, 1, 0);
  return midnight.getTime() - now;
};

export function createDiscoverStore({
  library,
  prefs,
  language,
  trashed,
  files = createDataFiles(),
  createEngine = (onCrash) => createDiscoverEngine({ onCrash }),
  now = Date.now,
  browserLanguages = () => globalThis.navigator?.languages ?? [],
  onReturn = returnsOfPage,
}: DiscoverDeps): StoreApi<DiscoverState> {
  const countryNow = (): ChartCountry => {
    const chosen = prefs.getState().country;
    return isChartCountry(chosen) ? chosen : chartCountryFor(browserLanguages());
  };

  return createStore<DiscoverState>((set, get) => {
    let session: Session | null = null;
    /** Pages that are open. */
    let open = 0;
    let disconnect = () => {};
    let endTimer: ReturnType<typeof setTimeout> | undefined;
    let wakeTimer: ReturnType<typeof setTimeout> | undefined;
    let changeTimer: ReturnType<typeof setTimeout> | undefined;
    let toldAt = -Infinity;
    /** One change of the reader after the other. */
    let telling: Promise<void> = Promise.resolve();
    /** What the current `version` stands for. */
    let shown: { reader: Reader | null; dates: DataDates } = { reader: null, dates: NO_DATES };

    // ---- The reader

    let trash: { load: number; books: Reader['trashed'] } = { load: -1, books: [] };
    const readTrash = async () => {
      const load = library.getState().committedLoadId;
      if (trash.load === load) return;
      try {
        trash = { load, books: await trashed() };
      } catch (e) {
        console.warn('Discover: the trash could not be read', e);
      }
    };
    /** The library is loaded, or could not be. */
    const libraryRead = () =>
      new Promise<void>((resolve) => {
        const isRead = () => ['ready', 'error'].includes(library.getState().status);
        if (isRead()) {
          resolve();
          return;
        }
        const stop = library.subscribe(() => {
          if (!isRead()) return;
          stop();
          resolve();
        });
      });

    /** Tells the engine of the reader as they are now. True when that is another one than before. */
    const tell = async (s: Session): Promise<boolean> => {
      await libraryRead();
      // After the library: a book that has just left it is in the trash by now.
      await readTrash();
      if (session !== s) return false;
      const reader: Reader = {
        books: ownBooksOf(library.getState().books),
        trashed: trash.books,
        hidden: prefs.getState().hidden,
        language: language.getState().active,
        today: dayOf(new Date(now())),
      };
      if (s.told !== null && sameReader(s.told, reader)) return false;
      s.told = reader;
      toldAt = now();
      await s.engine.setReader(reader);
      return true;
    };
    const update = (s: Session) => {
      telling = telling
        .then(async () => {
          if (await tell(s)) await publish(s);
        })
        .catch(() => undefined); // the engine has ended: `crashed` sees to it
      return telling;
    };
    const changed = () => {
      if (changeTimer !== undefined) return;
      changeTimer = setTimeout(
        () => {
          changeTimer = undefined;
          if (session !== null && open > 0) void update(session);
        },
        Math.max(SOON_MS, toldAt + PAUSE_MS - now()),
      );
    };

    // ---- The files

    const allFiles = (): DataFile[] => [
      { kind: 'catalogue' },
      { kind: 'charts', country: get().country },
      { kind: 'trending' },
    ];
    /** Something newer for a country that is no longer chosen comes too late. */
    const isWanted = (s: Session, file: DataFile) =>
      session === s && (file.kind !== 'charts' || file.country === get().country);
    const isDue = (s: Session, file: DataFile) =>
      // Also after the clock was set back.
      Math.abs(now() - (s.has.get(file.kind) ?? -Infinity)) >= LOOK_EVERY_MS;

    /** A new answer is there for the pages. `isNew`: whatever the dates and the reader say. */
    const publish = async (s: Session, isNew = false) => {
      const dates = await s.engine.dates();
      if (session !== s) return;
      const same =
        !isNew &&
        JSON.stringify(dates) === JSON.stringify(shown.dates) &&
        shown.reader !== null &&
        s.told !== null &&
        sameReader(shown.reader, s.told);
      shown = { reader: s.told, dates };
      set(({ catalogue, charts, version }) => ({
        catalogue: s.has.has('catalogue') ? 'ready' : catalogue,
        charts: s.has.has('charts') ? 'ready' : charts,
        dates,
        version: same ? version : version + 1,
      }));
    };

    /** The copy on the device. True when there is a valid one. */
    const readKept = async (s: Session, file: DataFile): Promise<boolean> => {
      const kept = await files.kept(file);
      if (kept === null || !isWanted(s, file)) return false;
      if (!(await s.engine.load(file, kept.bytes))) {
        // Of an older app, or damaged.
        await files.drop(file);
        return false;
      }
      if (!isWanted(s, file)) return false;
      s.has.set(file.kind, kept.looked);
      if (file.kind === 'catalogue') s.isKept = true;
      return true;
    };

    const running = new Map<string, Promise<void>>();
    /** Asks the site for a newer file; without one, what there is stays. */
    const refresh = (s: Session, file: DataFile): Promise<void> => {
      const name = file.kind === 'charts' ? file.country : file.kind;
      const work = running.get(name) ?? download(s, file).finally(() => running.delete(name));
      running.set(name, work);
      return work;
    };
    const download = async (s: Session, file: DataFile): Promise<void> => {
      try {
        const got = await files.download(file);
        if (!isWanted(s, file)) return;
        if (got === null) {
          s.has.set(file.kind, now());
          return;
        }
        if (!(await s.engine.load(file, got.bytes))) throw new Error('The file is not valid');
        if (!isWanted(s, file)) return;
        s.has.set(file.kind, now());
        await publish(s, true);
        const isKept = await got.keep();
        if (file.kind === 'catalogue') s.isKept = isKept;
      } catch (e) {
        if (!isWanted(s, file)) return;
        console.warn(`Discover: no newer ${file.kind}`, e);
        if (s.has.has(file.kind) || file.kind === 'trending') return;
        const { version } = get();
        // The answers change too: those of another country's chart are gone.
        set(
          file.kind === 'charts'
            ? { charts: 'failed', version: version + 1 }
            : { catalogue: 'failed' },
        );
      }
    };
    /** The copy on the device at once, and a newer one when it is time to look for it. */
    const fill = async (s: Session, file: DataFile): Promise<void> => {
      const has = await readKept(s, file).catch(() => false);
      if (!isWanted(s, file)) return;
      const newer = isDue(s, file) ? refresh(s, file) : undefined;
      // Without the catalogue there is nothing to say yet; the other files may come later.
      if (!has && file.kind === 'catalogue') await newer;
    };

    // ---- The engine

    const begin = (): Session => {
      const s: Session = {
        engine: createEngine(() => crashed(s)),
        has: new Map(),
        told: null,
        ready: Promise.resolve(),
        answered: false,
        isKept: false,
      };
      session = s;
      set(({ catalogue, charts }) => ({
        country: countryNow(),
        catalogue: catalogue === 'failed' ? 'loading' : catalogue,
        charts: charts === 'failed' ? 'loading' : charts,
      }));
      s.ready = Promise.all([tell(s), ...allFiles().map((file) => fill(s, file))])
        .then(() => publish(s))
        .catch(() => undefined); // as above
      if (open === 0) endLater();
      return s;
    };
    const crashed = (s: Session) => {
      if (session !== s) return;
      session = null;
      // It worked before, so the browser may have taken it away: once more, without a word.
      if (s.answered && open > 0) begin();
      else set({ catalogue: 'failed', charts: 'failed' });
    };
    const endLater = () => {
      clearTimeout(endTimer);
      endTimer = setTimeout(() => {
        if (open > 0 || session === null) return;
        // Where nothing can be kept, the catalogue would have to be downloaded again.
        if (session.has.has('catalogue') && !session.isKept) {
          endLater();
          return;
        }
        const { engine } = session;
        session = null;
        engine.close();
      }, END_AFTER_MS);
    };

    const ask = async <T>(question: (engine: DiscoverEngine) => Promise<T>): Promise<T> => {
      for (;;) {
        const s = session ?? begin();
        try {
          await s.ready;
          const answer = await question(s.engine);
          s.answered = true;
          return answer;
        } catch (e) {
          // Unless another engine has taken its place in the meantime.
          if (session === s || session === null) throw e;
        }
      }
    };

    // ---- The pages

    /** Another day, a while later, a connection again: looks at everything that may have changed. */
    const wake = () => {
      clearTimeout(wakeTimer);
      wakeTimer = setTimeout(wake, Math.min(untilMidnight(now()), LOOK_EVERY_MS));
      const s = session;
      if (s === null) return;
      void update(s);
      for (const file of allFiles()) if (isDue(s, file)) void refresh(s, file);
    };
    const follow = (): (() => void) => {
      clearTimeout(endTimer);
      if (session === null) begin();
      wake();
      const stops = [
        library.subscribe((state, before) => {
          if (state.books !== before.books) changed();
        }),
        language.subscribe(changed),
        prefs.subscribe((state, before) => {
          if (state.hidden !== before.hidden) changed();
          const country = countryNow();
          const s = session;
          if (country === get().country || s === null) return;
          set({ country, charts: 'loading' });
          s.has.delete('charts');
          void s.engine
            .forgetCharts()
            .then(() => fill(s, { kind: 'charts', country }))
            .then(() => (isWanted(s, { kind: 'charts', country }) ? publish(s) : undefined))
            .catch(() => undefined);
        }),
        onReturn(wake),
      ];
      return () => {
        for (const stop of stops) stop();
        clearTimeout(wakeTimer);
        clearTimeout(changeTimer);
        changeTimer = undefined;
        endLater();
      };
    };

    return {
      catalogue: 'loading',
      charts: 'loading',
      country: countryNow(),
      dates: NO_DATES,
      version: 0,

      start() {
        if (open++ === 0) disconnect = follow();
        let isOpen = true;
        return () => {
          if (!isOpen) return;
          isOpen = false;
          if (--open === 0) disconnect();
        };
      },
      retry() {
        const s = session;
        if (s === null) {
          begin();
          return;
        }
        const missing = allFiles().filter(({ kind }) => !s.has.has(kind));
        if (missing.length === 0) return;
        set(({ catalogue, charts }) => ({
          catalogue: catalogue === 'failed' ? 'loading' : catalogue,
          charts: charts === 'failed' ? 'loading' : charts,
        }));
        s.ready = Promise.all(missing.map((file) => fill(s, file)))
          .then(() => publish(s))
          .catch(() => undefined);
      },
      feed: (filters, perShelf) => ask((engine) => engine.feed(filters, perShelf)),
      shelf: (id, filters, limit) => ask((engine) => engine.shelf(id, filters, limit)),
      book: (key) => ask((engine) => engine.book(key)),
      basis: () => ask((engine) => engine.basis()),
    };
  });
}

const stores = new WeakMap<object, StoreApi<DiscoverState>>();

/** The one store of an open library, made when Discover is first opened. */
export function discoverStoreOf(
  app: {
    library: StoreApi<LibraryState>;
    discoverPrefs: StoreApi<DiscoverPrefsState>;
  },
  lib: Pick<Library, 'db'>,
  language: StoreApi<LanguageState>,
): StoreApi<DiscoverState> {
  let store = stores.get(app);
  if (store === undefined) {
    store = createDiscoverStore({
      library: app.library,
      prefs: app.discoverPrefs,
      language,
      trashed: () => trashedBooks(lib.db),
    });
    stores.set(app, store);
  }
  return store;
}
