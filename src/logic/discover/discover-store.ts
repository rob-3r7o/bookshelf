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
/** Files that arrive together are announced together: every time, the pages draw everything again. */
const TOGETHER_MS = 100;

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

/** Compared by identity: all of them are replaced when they change. */
interface Sources {
  readonly books: LibraryState['books'];
  readonly hidden: Reader['hidden'];
  readonly language: string;
}

/** An engine and what it was given. */
interface Session {
  readonly engine: DiscoverEngine;
  /** The files it has, with the time the site was last asked for a newer one. */
  readonly has: Map<DataFile['kind'], number>;
  /** The files that are being fetched for it. */
  readonly running: Map<DataFile, Promise<void>>;
  /** Resolves when it has crashed: nobody has to wait for its files then. */
  readonly ended: Promise<void>;
  end(): void;
  /** The reader it was told of, and what that reader was made from last. */
  told: Reader | null;
  from: Sources | null;
  /** It has taken over a file that the pages do not know of yet. */
  isNew: boolean;
  /** Resolves when questions have an answer: everything on the device is read, or there is nothing. */
  ready: Promise<void>;
  isSettled: boolean;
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
  now = Date.now,
  files = createDataFiles({ now }),
  createEngine = (onCrash) => createDiscoverEngine({ onCrash }),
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
    let newsTimer: ReturnType<typeof setTimeout> | undefined;
    let toldAt = -Infinity;
    /** One change of the reader after the other. */
    let telling: Promise<void> = Promise.resolve();
    /** What the current `version` stands for. */
    let shown: { reader: Reader | null; dates: DataDates } = { reader: null, dates: NO_DATES };

    // ---- The reader

    let trash: { load: number; books: Promise<Reader['trashed']> } | null = null;
    /** Read once for each load of the library. */
    const readTrash = (): Promise<Reader['trashed']> => {
      const load = library.getState().committedLoadId;
      if (trash?.load !== load) {
        const books = trashed().catch((e: unknown) => {
          console.warn('Discover: the trash could not be read', e);
          trash = null;
          return [];
        });
        trash = { load, books };
      }
      return trash.books;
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

    const sources = (): Sources => ({
      books: library.getState().books,
      hidden: prefs.getState().hidden,
      language: language.getState().active,
    });
    /** Tells the engine of the reader as they are now. True when that is another one than before. */
    const tell = async (s: Session): Promise<boolean> => {
      await libraryRead();
      // After the library: a book that has just left it is in the trash by now.
      const inTrash = await readTrash();
      if (session !== s) return false;
      s.from = sources();
      const reader: Reader = {
        ...s.from,
        books: ownBooksOf(s.from.books),
        trashed: inTrash,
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
        // Not for hours when the clock was set back.
        Math.min(PAUSE_MS, Math.max(SOON_MS, toldAt + PAUSE_MS - now())),
      );
    };

    // ---- The files

    const catalogueFile: DataFile = { kind: 'catalogue' };
    const trendingFile: DataFile = { kind: 'trending' };
    /** Another object for every choice: who goes back to a country begins anew with its chart. */
    let chartsFile: DataFile = { kind: 'charts', country: countryNow() };
    const allFiles = (): DataFile[] => [catalogueFile, chartsFile, trendingFile];
    /** What comes for a choice that was changed comes too late. */
    const isWanted = (s: Session, file: DataFile) =>
      session === s && (file.kind !== 'charts' || file === chartsFile);
    const isDue = (s: Session, file: DataFile) =>
      // Also after the clock was set back.
      Math.abs(now() - (s.has.get(file.kind) ?? -Infinity)) >= LOOK_EVERY_MS;

    /** Tells the pages when an answer may be another one than before. */
    const publish = async (s: Session) => {
      if (!s.isSettled) return; // `settle` does it at the end
      const dates = await s.engine.dates();
      if (session !== s) return;
      const isSame =
        !s.isNew &&
        JSON.stringify(dates) === JSON.stringify(shown.dates) &&
        shown.reader !== null &&
        s.told !== null &&
        sameReader(shown.reader, s.told);
      s.isNew = false;
      shown = { reader: s.told, dates };
      set(({ catalogue, charts, version }) => ({
        catalogue: s.has.has('catalogue') ? 'ready' : catalogue,
        charts: s.has.has('charts') ? 'ready' : charts,
        dates,
        version: isSame ? version : version + 1,
      }));
    };

    const publishSoon = (s: Session) => {
      clearTimeout(newsTimer);
      newsTimer = setTimeout(() => {
        publish(s).catch(() => undefined); // as above
      }, TOGETHER_MS);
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

    /** Asks the site for a newer file; without one, what there is stays. */
    const refresh = (s: Session, file: DataFile): Promise<void> => {
      const { running } = s;
      const work = running.get(file) ?? download(s, file).finally(() => running.delete(file));
      running.set(file, work);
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
        s.isNew = true;
        publishSoon(s);
        const isKept = await got.keep();
        if (file.kind === 'catalogue') s.isKept = isKept;
      } catch (e) {
        if (!isWanted(s, file)) return;
        console.warn(`Discover: no newer ${file.kind}`, e);
        if (s.has.has(file.kind)) return;
        if (file.kind === 'catalogue') set({ catalogue: 'failed' });
        // The answers change too: those with another country's chart are gone.
        else if (file.kind === 'charts' && get().charts !== 'failed')
          set(({ version }) => ({ charts: 'failed', version: version + 1 }));
      }
    };
    /**
     * The copy on the device at once, and a newer one when it is time to look for it. True when
     * there is a copy.
     */
    const fill = async (s: Session, file: DataFile): Promise<boolean> => {
      const has = await readKept(s, file).catch(() => false);
      if (!isWanted(s, file)) return false;
      const newer = isDue(s, file) ? refresh(s, file) : undefined;
      // Without the catalogue there is nothing to say yet; the other files may come later.
      if (!has && file.kind === 'catalogue') await newer;
      return has;
    };
    /** Reads these files: questions wait until that is done, or has failed. */
    const settle = (s: Session, wanted: readonly DataFile[]) => {
      s.isSettled = false;
      set(({ catalogue, charts }) => ({
        catalogue: catalogue === 'failed' ? 'loading' : catalogue,
        charts: charts === 'failed' ? 'loading' : charts,
      }));
      s.ready = Promise.all([tell(s), ...wanted.map((file) => fill(s, file))])
        .then(() => {
          s.isSettled = true;
          return publish(s);
        })
        .catch(() => undefined); // the engine has ended: `crashed` sees to it
    };
    /** Not before the copies on the device are read: they say when the site was last asked. */
    const lookAgain = async (s: Session) => {
      await s.ready;
      for (const file of allFiles()) if (isWanted(s, file) && isDue(s, file)) void refresh(s, file);
    };

    // ---- The engine

    const begin = (): Session => {
      let end = () => {};
      const ended = new Promise<void>((resolve) => (end = resolve));
      const s: Session = {
        engine: createEngine(() => crashed(s)),
        has: new Map(),
        running: new Map(),
        ended,
        end,
        told: null,
        from: null,
        isNew: false,
        ready: Promise.resolve(),
        isSettled: false,
        answered: false,
        isKept: false,
      };
      session = s;
      const country = countryNow();
      chartsFile = { kind: 'charts', country };
      set({ country });
      settle(s, allFiles());
      if (open === 0) endLater();
      return s;
    };
    const crashed = (s: Session) => {
      if (session !== s) return;
      session = null;
      s.end();
      // It worked before, so the browser may have taken it away: once more, without a word.
      if (s.answered) {
        if (open > 0) begin();
      } else set({ catalogue: 'failed', charts: 'failed' });
    };
    const endLater = () => {
      clearTimeout(endTimer);
      endTimer = setTimeout(() => {
        if (open > 0 || session === null) return;
        const { has, isKept, running } = session;
        // Where nothing can be kept, the catalogue would have to be downloaded again.
        if (running.size > 0 || (has.has('catalogue') && !isKept)) {
          endLater();
          return;
        }
        const { engine } = session;
        session = null;
        engine.close();
      }, END_AFTER_MS);
    };

    /** A page that opens again must not begin with the answer from before a change. */
    const isBehind = ({ from }: Session) => {
      const { books, hidden, language } = sources();
      return (
        from !== null &&
        (from.books !== books || from.hidden !== hidden || from.language !== language)
      );
    };

    const ask = async <T>(question: (engine: DiscoverEngine) => Promise<T>): Promise<T> => {
      for (;;) {
        // An engine that could not start is only tried again when the reader asks for it.
        if (session === null && get().catalogue === 'failed')
          throw new Error('The engine of Discover has stopped');
        const s = session ?? begin();
        try {
          if (!s.isSettled) await Promise.race([s.ready, s.ended]);
          if (isBehind(s)) await update(s);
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
      if (session === null) return;
      void update(session);
      void lookAgain(session);
    };
    /** Until the chart of another country is there, or has failed, the pages keep what they show. */
    const followCountry = () => {
      const country = countryNow();
      const s = session;
      if (country === get().country || s === null) return;
      const file: DataFile = { kind: 'charts', country };
      chartsFile = file;
      set({ country, charts: 'loading' });
      s.has.delete('charts');
      void s.engine
        .forgetCharts()
        .then(() => fill(s, file))
        .then((has) => (has ? publish(s) : undefined))
        .catch(() => undefined);
    };
    const retry = () => {
      if (session === null) begin();
      else if (get().catalogue === 'failed' || get().charts === 'failed') {
        const { has } = session;
        settle(
          session,
          allFiles().filter(({ kind }) => !has.has(kind)),
        );
      }
    };
    const follow = (): (() => void) => {
      clearTimeout(endTimer);
      // Restored settings may have brought another one while no page was open.
      followCountry();
      retry();
      wake();
      const stops = [
        library.subscribe((state, before) => {
          if (state.books !== before.books) changed();
        }),
        language.subscribe(changed),
        prefs.subscribe((state, before) => {
          if (state.hidden !== before.hidden) changed();
          followCountry();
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
      retry,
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
