// @vitest-environment jsdom
// What the app's frame shows of what syncs by itself: a dot with words where Settings is, and once a
// message. When it runs is in tests/logic/sync/auto-sync.test.ts.
import { act, cleanup, fireEvent, renderHook, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { keepAccount } from '../../src/logic/account/account-device';
import { keepAutoSync } from '../../src/logic/sync/auto-pref';
import AutoSyncing from '../../src/ui/app-shell/auto-syncing';
import { useAutoSyncing, useAutoSyncMissing } from '../../src/ui/app-shell/use-auto-sync';
import { renderRoutes } from './helpers/app-harness';
import { setViewportWidth } from './helpers/viewport';

const played = vi.hoisted(() => ({
  startAutoSync: vi.fn<(what: { onAttention: () => void }) => () => void>(),
}));
vi.mock('../../src/logic/sync/auto-sync', () => played);

const NEEDED = 'Syncing is waiting for you';
const AUTO = { link: 'l', account: 'a1' };
beforeEach(() => {
  localStorage.clear();
  keepAccount({ accountId: AUTO.account, email: null });
  window.scrollTo = () => undefined;
  played.startAutoSync.mockReturnValue(() => undefined);
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.resetAllMocks();
  localStorage.clear();
});

describe('the dot', () => {
  it.each([800, 1440])('is on Settings in the navigation (%i px), and goes again', (width) => {
    setViewportWidth(width);
    renderRoutes(['/']);
    const settings = () => screen.getByRole('link', { name: /^Settings/ });
    act(() => void keepAutoSync(AUTO));
    expect(settings().getAttribute('aria-label')).toBeNull();
    act(() => void keepAutoSync({ ...AUTO, attention: 'joining' }));
    expect(settings().getAttribute('aria-label')).toBe(`Settings. ${NEEDED}`);
    // Of no use to somebody else.
    act(() => keepAccount({ accountId: 'b2', email: null }));
    expect(settings().getAttribute('aria-label')).toBeNull();
    act(() => keepAccount({ accountId: AUTO.account, email: null }));
    expect(settings().getAttribute('aria-label')).toBe(`Settings. ${NEEDED}`);
    act(() => void keepAutoSync(null));
    expect(settings().getAttribute('aria-label')).toBeNull();
  });

  it('is on "More actions" on a phone, and in its menu', () => {
    setViewportWidth(390);
    keepAutoSync({ ...AUTO, attention: 'joining' });
    renderRoutes(['/']);
    fireEvent.click(screen.getByRole('button', { name: `More actions. ${NEEDED}` }));
    expect(screen.getByRole('menuitem', { name: `Settings. ${NEEDED}` })).toBeTruthy();
  });

  it('is on the account in Settings', async () => {
    setViewportWidth(390);
    keepAutoSync({ ...AUTO, attention: 'joining' });
    renderRoutes(['/settings']);
    expect((await screen.findByRole('link', { name: /^Account/ })).textContent).toContain(NEEDED);
  });
});

describe('the start', () => {
  it.each([
    ['the app goes online', () => window.dispatchEvent(new Event('online'))],
    ['it is seen again', () => document.dispatchEvent(new Event('visibilitychange'))],
  ])('could not be loaded: tried again when %s, and said until then', async (_, again) => {
    vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    const load = vi.fn<() => Promise<{ default: () => null }>>();
    load.mockRejectedValue(new Error('offline'));
    const seen = vi.spyOn(document, 'visibilityState', 'get').mockReturnValue('visible');
    const { result, rerender } = renderHook(
      ({ wanted }) => [useAutoSyncing(wanted, load), useAutoSyncMissing()] as const,
      { initialProps: { wanted: false } },
    );
    expect(load).not.toHaveBeenCalled();
    rerender({ wanted: true });
    await waitFor(() => expect(result.current).toEqual([null, true]));
    // Still nothing.
    act(() => void again());
    await waitFor(() => expect(load).toHaveBeenCalledTimes(2));
    await act(() => Promise.resolve());
    seen.mockReturnValue('hidden');
    act(() => void again());
    expect(load).toHaveBeenCalledTimes(2);
    seen.mockReturnValue('visible');
    const Part = () => null;
    load.mockResolvedValue({ default: Part });
    act(() => void again());
    await waitFor(() => expect(result.current).toMatchObject([{ type: Part }, false]));
    act(() => void again());
    expect(load).toHaveBeenCalledTimes(3);
  });

  it('is loaded only for who has agreed, and not with the app', () => {
    vi.useFakeTimers();
    setViewportWidth(1440);
    renderRoutes(['/']);
    act(() => void vi.advanceTimersByTime(60_000));
    expect(played.startAutoSync).not.toHaveBeenCalled();
  });

  it('the message has a way to the question, and is not said on its page', async () => {
    setViewportWidth(1440);
    const { stores, router } = renderRoutes(
      ['/a'],
      [
        { path: '/a', element: <AutoSyncing /> },
        { path: '/settings/account', element: <AutoSyncing /> },
      ],
    );
    expect(played.startAutoSync).not.toHaveBeenCalled();
    act(() => stores.library.setState({ status: 'ready' }));
    await waitFor(() => expect(played.startAutoSync).toHaveBeenCalledTimes(1), { timeout: 5000 });
    act(() => played.startAutoSync.mock.calls[0]![0].onAttention());
    expect(await screen.findByText(NEEDED)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Open' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/settings/account'));
    await waitFor(() => expect(screen.queryByText(NEEDED)).toBeNull());
    act(() => played.startAutoSync.mock.calls.at(-1)![0].onAttention());
    expect(screen.queryByText(NEEDED)).toBeNull();
  }, 15_000);
});
