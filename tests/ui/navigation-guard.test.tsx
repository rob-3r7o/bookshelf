// Several guards on one page: each is asked, the last to join first, and only the one that stopped
// the navigation sees it.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { StrictMode, useState } from 'react';
import { createMemoryRouter, Link, RouterProvider } from 'react-router';
import { afterEach, expect, it, vi } from 'vitest';
import { useNavigationGuard } from '../../src/ui/app-shell/use-navigation-guard';

afterEach(cleanup);

function Guard({ name, blocks }: { name: string; blocks: () => boolean }) {
  const blocker = useNavigationGuard(blocks);
  return (
    <p>
      {name}: {blocker.state}
      {blocker.state === 'blocked' && <button onClick={blocker.proceed}>go on</button>}
      {blocker.state === 'blocked' && <button onClick={blocker.reset}>stay</button>}
    </p>
  );
}

it('asks all, shows it to the one that stopped it, and goes on or stays', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  const form = vi.fn(() => true);
  const dialog = vi.fn(() => false);
  function Page() {
    const [both, setBoth] = useState(true);
    return (
      <>
        <Guard name="form" blocks={form} />
        {both && <Guard name="dialog" blocks={dialog} />}
        <button onClick={() => setBoth(false)}>remove dialog</button>
        <Link to="/other">other</Link>
      </>
    );
  }
  const router = createMemoryRouter([
    { path: '/', element: <Page /> },
    { path: '/other', element: <p>other page</p> },
  ]);
  render(
    <StrictMode>
      <RouterProvider router={router} />
    </StrictMode>,
  );
  const state = (name: string) =>
    screen.getByText(new RegExp(`^${name}:`)).firstChild!.parentElement!;
  const leave = () => act(() => fireEvent.click(screen.getByText('other')));

  await leave();
  expect(dialog).toHaveBeenCalledBefore(form);
  expect(state('form').textContent).toContain('blocked');
  expect(state('dialog').textContent).toContain('unblocked');
  await act(() => fireEvent.click(screen.getByText('stay')));
  expect(state('form').textContent).toContain('unblocked');
  expect(router.state.location.pathname).toBe('/');

  // The first to join still counts when the other says yes, and when it is gone.
  dialog.mockReturnValue(true);
  form.mockClear();
  await leave();
  expect(form).not.toHaveBeenCalled();
  expect(state('dialog').textContent).toContain('go on');
  await act(() => fireEvent.click(screen.getByText('remove dialog')));
  await leave();
  expect(state('form').textContent).toContain('go on');
  await act(() => fireEvent.click(screen.getByText('go on')));
  expect(await screen.findByText('other page')).toBeTruthy();
  expect(router.state.blockers.size).toBe(0);
  expect(warn).not.toHaveBeenCalled();
  warn.mockRestore();
});
