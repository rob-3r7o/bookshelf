// @vitest-environment jsdom
// The part "Covers" of the account page (plans/sync/covers-screens.md): what it shows for each state,
// and that an answer goes back with what was shown. The covers' store is played here;
// tests/logic/sync/covers has the real one, and e2e/phase-13/covers.spec.ts both together.
import { act, cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createStore, type StoreApi } from 'zustand/vanilla';
import type {
  CoversEnd,
  CoversStatus,
  CoversStoreState,
} from '../../src/logic/sync/covers/covers-store';
import type { Identity } from '../../src/logic/sync/covers/covers-state';
import type { CoverPair } from '../../src/logic/sync/covers/covers-switch';
import type { SyncStoreState } from '../../src/logic/sync/sync-store';
import { Book } from '../../src/model/book';
import {
  AppLibraryContext,
  AppStoresContext,
  createAppStores,
  type AppStores,
} from '../../src/ui/app-shell/app-stores';
import { useSyncAttention } from '../../src/ui/app-shell/use-auto-sync';
import { keepAutoSync } from '../../src/logic/sync/auto-pref';
import { ACCOUNT_KEY } from '../../src/logic/account/account-device';
import { CoversPart } from '../../src/ui/settings-screen/covers-part';
import { memoryLibrary, type TestLibrary } from '../helpers/library';

const played = vi.hoisted((): { store: unknown } => ({ store: null }));
vi.mock('../../src/logic/sync/covers/covers-store', () => ({
  coversStoreOf: () => played.store,
}));

const shown: Identity = {
  account: 'a1',
  link: 'l',
  library: 3,
  generation: 0,
  pictures: 'g0',
  epoch: 1,
  switchRev: 0,
};
const status = (more: Partial<CoversStatus> = {}): CoversStatus => ({
  shown,
  isOn: false,
  isDeleted: false,
  isClearing: false,
  hadEnough: null,
  covers: 0,
  online: 0,
  onlineTotal: null,
  pairs: [],
  left: [],
  exceptions: [],
  ...more,
});
const on = (more: Partial<CoversStatus> = {}) =>
  status({ isOn: true, covers: 120, online: 118, onlineTotal: 119, ...more });
const pair = (id: number, title: string): CoverPair => ({
  id,
  uuid: `u${id}`,
  title,
  token: `g0/${id}`,
  rev: id,
  shown,
});

const actions = {
  switchOn: vi.fn<CoversStoreState['switchOn']>(),
  switchOff: vi.fn<CoversStoreState['switchOff']>(),
  getAll: vi.fn<CoversStoreState['getAll']>(),
  stopGetAll: vi.fn<CoversStoreState['stopGetAll']>(),
  answer: vi.fn<CoversStoreState['answer']>(),
  deleteOnline: vi.fn<CoversStoreState['deleteOnline']>(),
  sizeHere: vi.fn<CoversStoreState['sizeHere']>(),
  pictures: vi.fn<CoversStoreState['pictures']>(),
  refresh: vi.fn<CoversStoreState['refresh']>(),
};
let covers: StoreApi<CoversStoreState>;
let sync: StoreApi<SyncStoreState>;
let lib: TestLibrary;
let stores: AppStores;
const said = vi.fn();
const onSignIn = vi.fn();

beforeEach(async () => {
  localStorage.clear();
  lib = await memoryLibrary();
  stores = createAppStores(lib, { storage: null, warn: () => undefined });
  covers = createStore<CoversStoreState>(() => ({
    status: status(),
    possible: true,
    running: null,
    wantsAll: false,
    waits: null,
    found: null,
    end: null,
    ...actions,
  }));
  played.store = covers;
  sync = createStore(() => ({
    covers: { possible: true, epoch: 1, coversRev: 0 },
  })) as unknown as StoreApi<SyncStoreState>;
  actions.refresh.mockResolvedValue();
  actions.sizeHere.mockResolvedValue(34_200_000);
  actions.switchOn.mockResolvedValue({ kind: 'done' });
  actions.switchOff.mockResolvedValue();
  actions.getAll.mockResolvedValue({ kind: 'done' });
  actions.deleteOnline.mockResolvedValue({ kind: 'done' });
  actions.answer.mockImplementation((pairs) => Promise.resolve(pairs.length));
  actions.pictures.mockImplementation((pairs) =>
    Promise.resolve(
      new Map(pairs.map(({ id }) => [id, { mine: new Uint8Array(1), online: null }])),
    ),
  );
  URL.createObjectURL = vi.fn(() => 'blob:x');
  URL.revokeObjectURL = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.resetAllMocks();
});

function show() {
  return render(
    <MemoryRouter>
      <AppLibraryContext.Provider value={lib}>
        <AppStoresContext.Provider value={stores}>
          <CoversPart syncStore={sync} onSignIn={onSignIn} onSay={said} />
        </AppStoresContext.Provider>
      </AppLibraryContext.Provider>
    </MemoryRouter>,
  );
}
const set = (state: Partial<CoversStoreState>) => act(() => covers.setState(state));
const part = () => screen.getByTestId('covers');
const button = (name: string | RegExp) => screen.getByRole('button', { name });
const press = (name: string | RegExp) =>
  act(async () => {
    const element = button(name);
    element.focus();
    fireEvent.click(element);
    await Promise.resolve();
  });

describe('off', () => {
  it('asks before anything is sent, with what is sent and how much', async () => {
    show();
    expect(part().textContent).toContain('Covers are not synced.');
    expect(screen.queryByRole('button', { name: /Delete/ })).toBeNull();
    await press('Sync covers too…');
    const dialog = screen.getByRole('dialog', { name: 'Sync covers too?' });
    await waitFor(() => expect(dialog.textContent).toContain('about 35 MB'));
    expect(dialog.textContent).toContain('your own photos too. A photo that came with a backup');
    expect(dialog.textContent).toContain('also when you take a cover off a book');
    expect(dialog.textContent).toContain('at most 10 MB');
    expect(within(dialog).getByRole('link').getAttribute('href')).toBe('/settings/privacy');
    await press('Not now');
    expect(actions.switchOn).not.toHaveBeenCalled();
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(button('Sync covers too…'));

    await press('Sync covers too…');
    await waitFor(() => expect(button('Sync covers').getAttribute('aria-disabled')).toBeNull());
    await press('Sync covers');
    expect(actions.switchOn).toHaveBeenCalledOnce();
    expect(actions.switchOn).toHaveBeenCalledWith(shown);
    expect(said).toHaveBeenLastCalledWith('Syncing covers is switched on.');
  });

  it('asks again, with a sentence, when something came between', async () => {
    const later = { ...shown, library: 4 };
    actions.switchOn.mockImplementationOnce(() => {
      covers.setState({ status: status({ shown: later }) });
      return Promise.resolve({ kind: 'outdated' });
    });
    show();
    await press('Sync covers too…');
    await waitFor(() => expect(button('Sync covers').getAttribute('aria-disabled')).toBeNull());
    await press('Sync covers');
    await waitFor(() =>
      expect(screen.getByRole('dialog').textContent).toContain('nothing was answered'),
    );
    await waitFor(() => expect(button('Sync covers').getAttribute('aria-disabled')).toBeNull());
    await press('Sync covers');
    expect(actions.switchOn).toHaveBeenLastCalledWith(later);
  });

  it('counts the size anew at each opening, and after something came between', async () => {
    const yes = () => button('Sync covers').getAttribute('aria-disabled');
    show();
    await press('Sync covers too…');
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('about 35 MB'));
    await press('Not now');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    let counted: (bytes: number) => void = () => undefined;
    actions.sizeHere.mockImplementationOnce(() => new Promise((resolve) => (counted = resolve)));
    await press('Sync covers too…');
    // Not yes to the number of before.
    expect(screen.getByRole('dialog').textContent).not.toContain('about 35 MB');
    expect(yes()).toBe('true');
    await act(async () => {
      counted(2_000_000);
      await Promise.resolve();
    });
    expect(screen.getByRole('dialog').textContent).toContain('about 2 MB');

    actions.switchOn.mockResolvedValueOnce({ kind: 'outdated' });
    actions.sizeHere.mockResolvedValueOnce(5_000_000);
    await press('Sync covers');
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('about 5 MB'));
  });

  it('says when the size could not be counted, and offers no yes until it was', async () => {
    actions.sizeHere.mockRejectedValueOnce(new Error('no'));
    show();
    await press('Sync covers too…');
    await waitFor(() =>
      expect(screen.getByRole('dialog').textContent).toContain('could not be counted'),
    );
    await press('Sync covers');
    expect(actions.switchOn).not.toHaveBeenCalled();
    await press('Try again');
    await waitFor(() => expect(screen.getByRole('dialog').textContent).toContain('about 35 MB'));
    await press('Sync covers');
    expect(actions.switchOn).toHaveBeenCalledOnce();
  });

  it('after a deletion says so, in the part and in the question', async () => {
    covers.setState({ status: status({ isDeleted: true, shown: { ...shown, switchRev: 4 } }) });
    show();
    expect(part().textContent).toContain('The covers online were deleted.');
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    await press('Sync covers too…');
    expect(screen.getByRole('dialog').textContent).toContain('deleted on one of your devices');
  });

  it('says when nobody knows whether they were deleted, and tries again', async () => {
    covers.setState({ status: status({ isClearing: true, shown: { ...shown, switchRev: 4 } }) });
    show();
    expect(part().textContent).toContain('could not be confirmed');
    await press('Try again');
    expect(actions.deleteOnline).toHaveBeenCalledWith({ ...shown, switchRev: 4 });
    expect(said).toHaveBeenLastCalledWith('The covers online were deleted.');
  });

  it('switched off by hand: they stay online, and can be deleted', async () => {
    covers.setState({ status: status({ shown: { ...shown, switchRev: 2 } }) });
    show();
    expect(part().textContent).toContain('The covers online stay there.');
    await press('Delete the covers online…');
    const dialog = screen.getByRole('dialog', { name: 'Delete the covers online?' });
    expect(dialog.textContent).toContain('Every device keeps its own');
    await press('Delete');
    expect(actions.deleteOnline).toHaveBeenCalledWith({ ...shown, switchRev: 2 });
    expect(said).toHaveBeenLastCalledWith('The covers online were deleted.');
  });

  it('asks again when a deletion was about what has changed', async () => {
    actions.deleteOnline.mockResolvedValueOnce({ kind: 'outdated' });
    covers.setState({ status: status({ shown: { ...shown, switchRev: 2 } }) });
    show();
    await press('Delete the covers online…');
    await press('Delete');
    await waitFor(() =>
      expect(screen.getByRole('dialog').textContent).toContain('nothing was answered'),
    );
  });

  it('not among the first 40 accounts: a sentence, and no button', () => {
    covers.setState({ possible: false });
    show();
    expect(part().textContent).toContain('Only the first 40 accounts');
    expect(screen.queryByRole('button')).toBeNull();
  });

  it('a server from before the covers: nothing of them', () => {
    sync.setState({ covers: null });
    show();
    expect(screen.queryByTestId('covers')).toBeNull();
  });

  it('says how the switching ended when it did not end well', () => {
    covers.setState({ end: { kind: 'unavailable' } });
    show();
    expect(screen.getByRole('note').textContent).toContain('cannot be reached');
  });

  it('counts the books without cover, and says that covers can be synced', () => {
    stores.library.setState({
      books: [new Book({ id: 1, title: 'B', author: 'A' } as never)],
    });
    show();
    expect(screen.getByTestId('sync-no-covers').textContent).toContain('Covers can be synced too');
    set({ status: on() });
    expect(screen.getByTestId('sync-no-covers').textContent).not.toContain('can be synced');
    set({ found: { left: { count: 1, bytes: 1 }, room: { bytes: 1, count: 1 } } });
    expect(screen.queryByTestId('sync-no-covers')).toBeNull();
  });
});

describe('on', () => {
  it('says how far it is and what room is used', () => {
    covers.setState({
      status: on(),
      found: { left: { count: 2, bytes: 1_400_000 }, room: { bytes: 34_100_000, count: 118 } },
    });
    show();
    expect(screen.getByTestId('covers-counts').textContent).toBe('Covers here: 120. Online: 119.');
    expect(part().textContent).toContain('Room used online: 35 of 60 MB');
    const bar = screen.getByRole('progressbar', { name: /Room used online/ });
    expect(Number(bar.getAttribute('aria-valuenow'))).toBe(57);
    expect(screen.getByTestId('covers-left').textContent).toBe('Still to move: 2 (about 2 MB)');
    set({ running: 'round' });
    expect(screen.getByRole('progressbar', { name: 'Syncing covers…' })).toBeTruthy();
    // While it runs, what it has found moves.
    expect(screen.getByTestId('covers-counts').textContent).toBe('Covers here: 120. Online: 118.');
  });

  it('counts all that are online, also those that differ, and says nothing before a list', () => {
    covers.setState({
      status: on({ covers: 3, online: 0, onlineTotal: 3, pairs: [pair(1, 'Alpha')] }),
    });
    show();
    const counts = () => screen.getByTestId('covers-counts').textContent;
    expect(counts()).toBe('Covers here: 3. Online: 3.');
    set({ status: on({ covers: 3, online: 0, onlineTotal: null }) });
    expect(counts()).toBe('Covers here: 3.');
    // Deleted elsewhere meanwhile: what an earlier round found is not said, also while one runs.
    set({
      running: 'round',
      found: { left: { count: 0, bytes: 0 }, room: { bytes: 9, count: 9 } },
    });
    expect(counts()).toBe('Covers here: 3.');
    expect(part().textContent).not.toContain('Room used online');
  });

  it('gets all of them when asked, and can be stopped; the focus stays', async () => {
    covers.setState({
      status: on(),
      found: { left: { count: 2, bytes: 12_000_000 }, room: { bytes: 1, count: 1 } },
    });
    let end: (end: CoversEnd) => void = () => undefined;
    actions.getAll.mockReturnValueOnce(new Promise((resolve) => (end = resolve)));
    show();
    await press('Get all covers now (about 12 MB)');
    expect(actions.getAll).toHaveBeenCalledOnce();
    set({ wantsAll: true });
    expect(document.activeElement).toBe(button('Stop getting all covers'));
    await press('Stop getting all covers');
    expect(actions.stopGetAll).toHaveBeenCalledOnce();
    await act(async () => {
      end({ kind: 'done' });
      await Promise.resolve();
    });
    expect(said).toHaveBeenLastCalledWith('All covers are synced.');
    // All of them have come: the button goes, and the focus goes to the heading.
    set({ wantsAll: false, found: { left: { count: 0, bytes: 0 }, room: { bytes: 1, count: 1 } } });
    expect(document.activeElement).toBe(screen.getByRole('heading', { name: 'Covers' }));
  });

  it.each([
    [{ waits: 'offline' }, 'You are offline'],
    [{ waits: 'elsewhere' }, 'Another tab or window'],
    [{ end: { kind: 'elsewhere' } }, 'Another tab or window'],
    [{ end: { kind: 'unavailable' } }, 'cannot be reached'],
    [{ end: { kind: 'failed', error: new Error() } }, 'Something went wrong'],
    [{ status: on({ hadEnough: { whose: 'server', until: 0 } }) }, 'Enough for today'],
    [
      {
        status: on({ hadEnough: { whose: 'device', until: 0 } }),
        found: { left: { count: 1, bytes: 1 }, room: { bytes: 1, count: 1 } },
      },
      'at most 10 MB of covers move in a day',
    ],
    [{ status: on({ hadEnough: { whose: 'space', until: 0 } }) }, 'not enough room on this device'],
    [{ status: on({ exceptions: [{ id: 1, title: 'B', why: 'full' }] }) }, 'no room left online'],
  ] as const)('what stops it: %o', (state, sentence) => {
    covers.setState({ status: on(), ...state } as never);
    show();
    expect(part().textContent).toContain(sentence);
  });

  it('says once that another tab is at it', () => {
    covers.setState({ status: on(), waits: 'elsewhere', end: { kind: 'elsewhere' } });
    show();
    expect(part().textContent?.match(/Another tab or window/g)).toHaveLength(1);
  });

  it('asks to sign in again when the sign-in has ended', async () => {
    covers.setState({ status: on(), end: { kind: 'signed-out' } });
    show();
    await press('Sign in again');
    expect(onSignIn).toHaveBeenCalled();
  });

  it('lists the books whose cover stays, with links and the reason', async () => {
    covers.setState({
      status: on({
        exceptions: [
          { id: 7, title: 'Big', why: 'too-big' },
          { id: 8, title: 'Odd', why: 'unsupported' },
          { id: 9, title: 'Kept', why: 'left' },
        ],
      }),
    });
    show();
    expect(part().textContent).toContain('Books whose cover is not synced: 2');
    expect(screen.queryByRole('link', { name: 'Big' })).toBeNull();
    await press('Show the books');
    expect(screen.getByRole('link', { name: 'Big' }).getAttribute('href')).toBe('/book/7');
    expect(part().textContent).toContain('larger than 1 MB');
    expect(part().textContent).toContain('cannot read the picture');
    expect(screen.queryByRole('link', { name: 'Kept' })).toBeNull();
  });

  it('stops syncing them', async () => {
    covers.setState({ status: on() });
    show();
    await press('Stop syncing covers');
    expect(actions.switchOff).toHaveBeenCalledOnce();
  });
});

describe('the question', () => {
  const two = [pair(1, 'Alpha'), pair(2, 'Beta')];
  const ask = async (more: Partial<CoversStatus> = {}) => {
    covers.setState({ status: on({ pairs: two, ...more }) });
    show();
    expect(screen.getByTestId('covers-question').textContent).toContain(
      'Books with another cover here than online: 2',
    );
    await press('Compare');
    return screen.getByRole('dialog', { name: 'Compare the covers' });
  };

  it('shows both pictures of each, with nothing chosen', async () => {
    const dialog = await ask();
    await waitFor(() =>
      expect(within(dialog).getByRole('img', { name: 'Cover here: Alpha' })).toBeTruthy(),
    );
    // Online is not there: it says so, instead of a picture.
    expect(within(dialog).queryByRole('img', { name: /online/ })).toBeNull();
    expect(dialog.textContent).toContain('This picture cannot be shown.');
    expect(within(dialog).queryAllByRole('radio', { checked: true })).toHaveLength(0);
    expect(within(dialog).getAllByRole('radio')).toHaveLength(6);
    expect(actions.pictures).toHaveBeenCalledWith(two);
    expect(button('Save my choices: 0').getAttribute('aria-disabled')).toBe('true');
  });

  /** As a reader: waits for the pictures, then presses it. */
  const save = async (name: string) => {
    await waitFor(() => expect(button(name).getAttribute('aria-disabled')).toBeNull());
    await press(name);
  };
  const checked = () =>
    screen.queryAllByRole('radio', { checked: true }).map((r) => r.closest('label')!.textContent);

  it('selecting all only chooses: nothing is answered before it is saved', async () => {
    await ask();
    await press('Select those of this device for all');
    expect(checked()).toEqual(['Use the one here', 'Use the one here']);
    expect(actions.answer).not.toHaveBeenCalled();
    expect(screen.getByRole('dialog').textContent).toContain(
      'Selected for 2 books: Use the one here',
    );
    await press('Select those online for all');
    expect(checked()).toEqual(['Use the one online', 'Use the one online']);
    expect(actions.answer).not.toHaveBeenCalled();
    await save('Save my choices: 2');
    expect(actions.answer).toHaveBeenCalledOnce();
    expect(actions.answer).toHaveBeenCalledWith(two, 'use-online');
    expect(said).toHaveBeenLastCalledWith('Your choice is saved.');
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('saves nothing but "leave" while the pictures are not seen', async () => {
    actions.pictures.mockResolvedValueOnce(null);
    const dialog = await ask();
    await waitFor(() => expect(dialog.textContent).toContain('could not be loaded'));
    const saving = () => button('Save my choices: 2').getAttribute('aria-disabled');
    await press('Select those online for all');
    expect(saving()).toBe('true');
    await press('Save my choices: 2');
    expect(actions.answer).not.toHaveBeenCalled();
    await press('Select “leave as it is” for all');
    expect(saving()).toBeNull();
    await press('Save my choices: 2');
    expect(actions.answer).toHaveBeenCalledWith(two, 'left');
  });

  it('stays while the choices are saved', async () => {
    let answered: (counted: number) => void = () => undefined;
    actions.answer.mockImplementationOnce(() => new Promise((resolve) => (answered = resolve)));
    const dialog = await ask();
    await press('Select those online for all');
    await save('Save my choices: 2');
    expect(within(dialog).getByRole('progressbar', { name: 'Saving your choices…' })).toBeTruthy();
    expect(button('Close').getAttribute('aria-disabled')).toBe('true');
    await press('Close');
    fireEvent.keyDown(dialog, { key: 'Escape' });
    fireEvent.click(document.querySelector('.MuiBackdrop-root')!);
    expect(screen.getByRole('dialog')).toBeTruthy();
    await act(async () => {
      answered(2);
      await Promise.resolve();
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(said).toHaveBeenLastCalledWith('Your choice is saved.');
  });

  it('answers only those that the reader chose', async () => {
    const dialog = await ask();
    const [, beta] = within(dialog).getAllByRole('listitem');
    fireEvent.click(within(beta!).getByRole('radio', { name: 'Use the one online' }));
    await save('Save my choices: 1');
    expect(actions.answer).toHaveBeenCalledOnce();
    expect(actions.answer).toHaveBeenCalledWith([two[1]], 'use-online');
  });

  it('asks again about those that changed meanwhile, and says how many counted', async () => {
    actions.answer.mockImplementationOnce(() => {
      covers.setState({ status: on({ pairs: [{ ...pair(2, 'Beta'), rev: 9 }] }) });
      return Promise.resolve(1);
    });
    const dialog = await ask();
    await press('Select those online for all');
    await save('Save my choices: 2');
    expect(dialog.textContent).toContain('1 of 2 answers counted');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(1);
    expect(checked()).toEqual([]);
  });

  it('says so when nothing counted', async () => {
    actions.answer.mockResolvedValueOnce(0);
    const dialog = await ask();
    await press('Select “leave as it is” for all');
    await save('Save my choices: 2');
    expect(dialog.textContent).toContain('nothing was answered');
    expect(within(dialog).getAllByRole('listitem')).toHaveLength(2);
  });

  it('can be answered anew for what was left as it is', async () => {
    covers.setState({ status: on({ left: [pair(3, 'Gamma')] }) });
    show();
    await press('Compare');
    await press('Select those online for all');
    await save('Save my choices: 1');
    expect(actions.answer).toHaveBeenCalledWith([pair(3, 'Gamma')], 'use-online');
  });

  it('pictures of a question that is old by now: said, and what is asked now is shown', async () => {
    covers.setState({ status: on({ pairs: two }) });
    actions.pictures.mockImplementationOnce(() => {
      covers.setState({ status: on({ pairs: [pair(3, 'Gamma')] }) });
      return Promise.resolve('outdated');
    });
    show();
    await press('Compare');
    await screen.findByRole('img', { name: /Cover here:.*Gamma/ });
    expect(screen.getByRole('dialog').textContent).toContain('Something has changed meanwhile');
    expect(screen.queryByText('Alpha')).toBeNull();
  });

  it('pictures that did not come can be asked for again', async () => {
    actions.pictures.mockResolvedValueOnce(null);
    const dialog = await ask();
    await waitFor(() => expect(dialog.textContent).toContain('could not be loaded'));
    await press('Try again');
    await waitFor(() => expect(within(dialog).getAllByRole('img')).toHaveLength(2));
  });

  it('shows ten books on a page, keeps what was chosen, and lets the pictures of a page go', async () => {
    const many = Array.from({ length: 14 }, (_, i) => pair(i + 1, `Book ${i + 1}`));
    let made = 0;
    URL.createObjectURL = vi.fn(() => `blob:${++made}`);
    covers.setState({ status: on({ pairs: many }) });
    show();
    await press('Compare');
    const dialog = screen.getByRole('dialog');
    const items = () => within(dialog).getAllByRole('listitem');
    await waitFor(() => expect(actions.pictures).toHaveBeenCalledTimes(4));
    expect(actions.pictures.mock.calls.map(([some]) => some.length)).toEqual([3, 3, 3, 1]);
    expect(items()).toHaveLength(10);
    expect(dialog.textContent).toContain('1 to 10 of 14');
    expect(button('Previous books').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(within(items()[0]!).getByRole('radio', { name: 'Use the one online' }));
    expect(URL.revokeObjectURL).not.toHaveBeenCalled();

    await press('Next books');
    expect(vi.mocked(URL.revokeObjectURL).mock.calls).toHaveLength(10);
    expect(items()).toHaveLength(4);
    expect(dialog.textContent).toContain('11 to 14 of 14');
    expect(document.activeElement).toBe(items()[0]);
    expect(button('Next books').getAttribute('aria-disabled')).toBe('true');
    fireEvent.click(within(items()[1]!).getByRole('radio', { name: 'Use the one here' }));
    await waitFor(() => expect(within(dialog).getAllByRole('img')).toHaveLength(4));

    await press('Previous books');
    expect(vi.mocked(URL.revokeObjectURL).mock.calls).toHaveLength(14);
    expect(checked()).toEqual(['Use the one online']);
    await save('Save my choices: 2');
    expect(actions.answer.mock.calls).toEqual([
      [[many[11]], 'use-mine'],
      [[many[0]], 'use-online'],
    ]);
    // The rest of the URLs go with the dialog.
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(vi.mocked(URL.revokeObjectURL).mock.calls).toHaveLength(made);
  });

  const many = (count: number) =>
    Array.from({ length: count }, (_, i) => pair(i + 1, `Book ${i + 1}`));
  /** Both pictures of each are there. */
  const whole: CoversStoreState['pictures'] = (pairs) =>
    Promise.resolve(
      new Map(pairs.map(({ id }) => [id, { mine: new Uint8Array(1), online: new Uint8Array(1) }])),
    );
  const compareThem = async (pairs: readonly CoverPair[]) => {
    covers.setState({ status: on({ pairs }) });
    show();
    await press('Compare');
    return screen.getByRole('dialog');
  };
  /** What the save button is described by. */
  const warning = () => {
    const id = button(/^Save my choices/).getAttribute('aria-describedby');
    return id ? document.getElementById(id)!.textContent : null;
  };
  const images = (dialog: HTMLElement, count: number) =>
    waitFor(() => expect(within(dialog).queryAllByRole('img')).toHaveLength(count));

  it('says how many books that would be replaced were not looked at', async () => {
    actions.pictures.mockImplementation(whole);
    const dialog = await compareThem(many(14));
    await images(dialog, 20);
    expect(warning()).toBeNull();
    await press('Select those online for all');
    expect(warning()).toBe('Of these, 4 books you have not looked at.');
    await press('Select “leave as it is” for all');
    expect(warning()).toBeNull();
    await press('Select those of this device for all');
    await press('Next books');
    await images(dialog, 8);
    expect(warning()).toBeNull();
    // Still looked at, when their pictures are gone again.
    await press('Previous books');
    expect(warning()).toBeNull();
  });

  it('a book with a picture that could not be shown was not looked at; one, and said so', async () => {
    const dialog = await compareThem([pair(1, 'Alpha')]);
    await images(dialog, 1);
    await press('Select those online for all');
    expect(warning()).toBe('Of these, 1 book you have not looked at.');
    expect(dialog.textContent).toContain('Selected for 1 book: Use the one online');
  });

  it('ignores "outdated" from a page that was left', async () => {
    actions.pictures.mockImplementation(whole);
    let late: (answer: 'outdated') => void = () => undefined;
    actions.pictures.mockImplementationOnce(() => new Promise((resolve) => (late = resolve)));
    const dialog = await compareThem(many(14));
    await press('Select those online for all');
    await press('Next books');
    await images(dialog, 8);
    await act(async () => {
      late('outdated');
      await Promise.resolve();
    });
    expect(dialog.textContent).toContain('11 to 14 of 14');
    expect(dialog.textContent).not.toContain('Something has changed');
    expect(button('Save my choices: 14')).toBeTruthy();
  });

  it('keeps the choices of the books whose pictures are the same, and says what was dropped', async () => {
    const [alpha, beta] = two;
    actions.pictures.mockImplementation(whole);
    actions.answer.mockImplementationOnce(() => {
      covers.setState({ status: on({ pairs: [alpha!, { ...beta!, rev: 9 }] }) });
      return Promise.resolve(0);
    });
    const dialog = await compareThem(two);
    await images(dialog, 4);
    await press('Select those online for all');
    await save('Save my choices: 2');
    expect(dialog.textContent).toContain('nothing was answered');
    expect(dialog.textContent).toContain('1 of your choices no longer fits and was removed.');
    expect(checked()).toEqual(['Use the one online']);
    expect(button('Save my choices: 1')).toBeTruthy();
  });

  it('names each book with its place, which is where the focus goes on a new page', async () => {
    const dialog = await compareThem(many(14));
    await press('Next books');
    const first = within(dialog).getByRole('listitem', { name: /Book 11.*, 11 of 14$/ });
    expect(document.activeElement).toBe(first);
  });

  it('is told to the menu, for who is signed in', () => {
    localStorage.setItem(ACCOUNT_KEY, JSON.stringify({ accountId: 'a1', email: null }));
    keepAutoSync({ link: 'l', account: 'a1' });
    function Dot() {
      return <span data-testid="dot">{String(useSyncAttention())}</span>;
    }
    covers.setState({ status: on({ pairs: two }) });
    render(<Dot />);
    show();
    expect(screen.getByTestId('dot').textContent).toBe('true');
    set({ status: on() });
    expect(screen.getByTestId('dot').textContent).toBe('false');
  });

  it('is said when it appears', () => {
    covers.setState({ status: on() });
    show();
    expect(said).not.toHaveBeenCalled();
    set({ status: on({ pairs: two }) });
    expect(said).toHaveBeenLastCalledWith('Books with another cover here than online: 2');
  });
});
