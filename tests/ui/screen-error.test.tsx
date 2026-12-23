// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import { reloadOnce } from '../../src/ui/app-shell/reload-once';
import { ScreenError } from '../../src/ui/app-shell/screen-error';
import { loadScreen } from '../../src/ui/app-shell/screen-load-error';
import { renderRoutes } from './helpers/app-harness';

// As just after a reload: the error screen does not try another one by itself.
beforeEach(() => sessionStorage.setItem('bookshelf:reloaded-at', String(Date.now())));

it('reloads once when files are gone after an update: not again, not when unreachable', async () => {
  sessionStorage.clear();
  const reload = vi.fn();
  let time = Date.now();
  const reachable = vi.fn(() => Promise.resolve(true));
  const options = { reload, reachable, now: () => time };
  reachable.mockResolvedValueOnce(false);
  expect(await reloadOnce(() => true, options)).toBe(false);
  expect(await reloadOnce(() => false, options)).toBe(false); // left meanwhile, or a job started
  expect(await reloadOnce(() => true, options)).toBe(true);
  time += 60_000;
  expect(await reloadOnce(() => true, options)).toBe(false);
  expect(reload).toHaveBeenCalledTimes(1);
  time += 5 * 60_000;
  expect(await reloadOnce(() => true, options)).toBe(true); // the next update
});

it('a screen that fails to load can be loaded again, keeping its address', async () => {
  const load = vi
    .fn<() => Promise<{ Screen: () => string }>>()
    .mockRejectedValueOnce(new TypeError('Failed to fetch'))
    .mockResolvedValue({ Screen: () => 'the screen' });
  const { router } = renderRoutes(
    ['/later?isbn=1'],
    [
      {
        errorElement: <ScreenError />,
        hydrateFallbackElement: <p />,
        children: [
          { path: 'later', lazy: async () => ({ Component: (await loadScreen(load)).Screen }) },
        ],
      },
    ],
  );
  expect((await screen.findByTestId('screen-error')).textContent).toContain(
    'This page could not be loaded.',
  );
  fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
  expect(await screen.findByText('the screen')).toBeTruthy();
  expect(router.state.location.search).toBe('?isbn=1');
  expect(load).toHaveBeenCalledTimes(2);
});

it('a crash is not blamed on the connection', async () => {
  const silent = vi.spyOn(console, 'error').mockImplementation(() => undefined);
  const Broken = () => {
    throw new Error('bug');
  };
  renderRoutes(['/'], [{ errorElement: <ScreenError />, path: '/', element: <Broken /> }]);
  expect((await screen.findByTestId('screen-error')).textContent).toContain(
    'Something went wrong on this page.',
  );
  silent.mockRestore();
});
