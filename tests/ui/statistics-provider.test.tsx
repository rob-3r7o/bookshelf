import { act, render } from '@testing-library/react';
import { StrictMode, useEffect } from 'react';
import { describe, expect, it, vi } from 'vitest';
import type { Library } from '../../src/core/helpers/backup/backup-general';
import { memoryLibrary } from '../helpers/library';
import { createThemeBloc } from '../../src/logic/bloc/theme-bloc/theme-bloc';
import { ThemeStoreContext } from '../../src/ui/theme-context';
import { AppStoresProvider } from '../../src/ui/app-shell/app-stores-provider';
import { useAppStores, type AppStores } from '../../src/ui/app-shell/app-stores';

const theme = createThemeBloc({ storage: null, warn: () => undefined });
const current = vi.hoisted(() => ({ lib: null as Library | null }));
vi.mock('../../src/database/database-context', () => ({ useDatabase: () => current.lib?.db }));
vi.mock('../../src/resources/library', () => ({ browserLibrary: () => current.lib }));
vi.mock('../../src/ui/app-shell/backfill-on-ready', () => ({
  backfillWhenReady: () => () => undefined,
}));

function Probe({ capture }: { capture: (stores: AppStores) => void }) {
  const stores = useAppStores();
  useEffect(() => capture(stores), [capture, stores]);
  return null;
}

function mount(lib: Library, strict = false) {
  current.lib = lib;
  let stores!: AppStores;
  const capture = (value: AppStores) => {
    stores = value;
  };
  const tree = () => (
    <ThemeStoreContext value={theme}>
      <AppStoresProvider>
        <Probe capture={capture} />
      </AppStoresProvider>
    </ThemeStoreContext>
  );
  const view = render(strict ? <StrictMode>{tree()}</StrictMode> : tree());
  return {
    stores,
    unmount: view.unmount,
    replace(next: Library) {
      current.lib = next;
      view.rerender(tree());
      return stores;
    },
  };
}

// Hold the first reply of each stream, including the abandoned StrictMode start.
async function controlledLibrary(fail = false) {
  const lib = await memoryLibrary();
  const subscribe = lib.events.subscribe.bind(lib.events);
  let live = 0;
  vi.spyOn(lib.events, 'subscribe').mockImplementation((listener) => {
    const stop = subscribe(listener);
    live++;
    return () => {
      live--;
      stop();
    };
  });
  const reads = { books: 0, goals: 0 };
  let release!: () => void;
  const pending = new Promise<void>((resolve) => {
    release = resolve;
  });
  const select = lib.db.select.bind(lib.db);
  lib.db.select = async (sql, bind) => {
    const rows = await select(sql, bind);
    const stream = sql.startsWith('SELECT * FROM booksTable')
      ? 'books'
      : Array.isArray(bind) && bind.includes('reading_challenges')
        ? 'goals'
        : null;
    if (stream && ++reads[stream] === 1) {
      await pending;
      if (fail) throw new Error('abandoned read');
    }
    return rows;
  };
  return { lib, reads, release, live: () => live };
}

const flush = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 0));
  });
function states(stores: AppStores) {
  return [
    stores.library.getState(),
    stores.challenges.getState(),
    stores.statistics.getState(),
  ] as const;
}

describe('AppStoresProvider statistics streams', () => {
  it.each(['success', 'failure'])(
    'ignores late %s from both streams after unmount',
    async (outcome) => {
      const source = await controlledLibrary(outcome === 'failure');
      const view = mount(source.lib);
      await flush();
      expect(source.reads).toEqual({ books: 1, goals: 1 });
      // Statistics, books, goals, the cover cache, the backup reminder and the unfinished book each
      // own one subscription.
      expect(source.live()).toBe(6);
      view.unmount();
      const stopped = states(view.stores);
      expect(source.live()).toBe(0);
      source.release();
      await flush();
      states(view.stores).forEach((state, i) => expect(state).toBe(stopped[i]));
    },
  );

  it('keeps one live subscription per store after StrictMode restarts both loads', async () => {
    const source = await controlledLibrary(true);
    const view = mount(source.lib, true);
    await flush();
    expect(source.reads).toEqual({ books: 2, goals: 2 });
    expect(source.live()).toBe(6);
    const ready = states(view.stores);
    expect(ready[2].status).toBe('ready-empty');
    source.release();
    await flush();
    states(view.stores).forEach((state, i) => expect(state).toBe(ready[i]));
    source.lib.events.emit({ kind: 'all' });
    await flush();
    expect(source.reads).toEqual({ books: 3, goals: 3 });
    expect(view.stores.statistics.getState().status).toBe('ready-empty');
    view.unmount();
    expect(source.live()).toBe(0);
  });

  it('detaches the replaced library and discards both pending replies', async () => {
    const old = await controlledLibrary();
    const next = await controlledLibrary();
    const view = mount(old.lib);
    await flush();
    const dispose = vi.spyOn(view.stores.covers, 'dispose');
    const replacement = view.replace(next.lib);
    const stopped = states(view.stores);
    expect(old.live()).toBe(0);
    expect(next.live()).toBe(6);
    next.release();
    await flush();
    const ready = states(replacement);
    expect(ready[2].status).toBe('ready-empty');
    old.lib.events.emit({ kind: 'all' });
    old.release();
    await flush();
    expect(old.reads).toEqual({ books: 1, goals: 1 });
    expect(next.reads).toEqual({ books: 1, goals: 1 });
    states(view.stores).forEach((state, i) => expect(state).toBe(stopped[i]));
    states(replacement).forEach((state, i) => expect(state).toBe(ready[i]));
    view.unmount();
    expect(next.live()).toBe(0);
    expect(dispose).toHaveBeenCalledTimes(1);
  });
});
