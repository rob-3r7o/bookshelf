// @vitest-environment jsdom
import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { ScreenError } from '../../src/ui/app-shell/screen-error';
import { loadScreen } from '../../src/ui/app-shell/screen-load-error';
import { renderRoutes } from './helpers/app-harness';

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
