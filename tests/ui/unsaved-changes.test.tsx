// Unsaved-changes guard: router blocker (in-app links, browser Back) and beforeunload.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, Link, RouterProvider, useNavigate } from 'react-router';
import { afterEach, describe, expect, it } from 'vitest';
import { UnsavedChangesDialog } from '../../src/ui/app-shell/unsaved-changes-dialog';
import { useUnsavedChangesGuard } from '../../src/ui/app-shell/use-unsaved-changes';
import { setViewportWidth } from './helpers/viewport';

afterEach(cleanup);

function Form() {
  const [dirty, setDirty] = useState(false);
  const { blocker, allowLeaving } = useUnsavedChangesGuard(dirty);
  const navigate = useNavigate();
  return (
    <div>
      <button onClick={() => setDirty(true)}>edit</button>
      <button onClick={() => setDirty(false)}>revert</button>
      <button
        onClick={() => {
          allowLeaving();
          void navigate('/saved');
        }}
      >
        save
      </button>
      <Link to="/other">other</Link>
      <Link to="/form?tab=2">query</Link>
      <Link to="#section">hash</Link>
      <UnsavedChangesDialog blocker={blocker} />
    </div>
  );
}

function setup(initial = ['/', '/form'], index = 1) {
  setViewportWidth(800);
  const router = createMemoryRouter(
    [
      { path: '/', element: <p>home</p> },
      { path: '/form', element: <Form /> },
      { path: '/other', element: <p>other page</p> },
      { path: '/saved', element: <p>saved page</p> },
    ],
    { initialEntries: initial, initialIndex: index },
  );
  render(<RouterProvider router={router} />);
  return router;
}

describe('router blocker', () => {
  it('lets a clean form leave', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('other'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/other'));
  });

  it('asks before an in-app link leaves a dirty form; Keep editing stays', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('edit'));
    fireEvent.click(screen.getByText('other'));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/form');
    fireEvent.click(screen.getByText('Keep editing'));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(router.state.location.pathname).toBe('/form');
  });

  it('Discard continues to the blocked destination', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('edit'));
    fireEvent.click(screen.getByText('other'));
    fireEvent.click(await screen.findByText('Discard'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/other'));
  });

  it('also holds browser Back (a POP navigation)', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('edit'));
    await act(async () => {
      await router.navigate(-1);
    });
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/form');
    fireEvent.click(screen.getByText('Discard'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/'));
  });

  it('stops asking once the form is clean again', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('edit'));
    fireEvent.click(screen.getByText('revert'));
    fireEvent.click(screen.getByText('other'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/other'));
  });

  it('does not ask after allowLeaving() (the save path)', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('edit'));
    fireEvent.click(screen.getByText('save'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/saved'));
    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('asks again if the user edits after a failed save', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('edit'));
    fireEvent.click(screen.getByText('revert'));
    fireEvent.click(screen.getByText('edit')); // dirty again re-arms the guard
    fireEvent.click(screen.getByText('other'));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/form');
  });
});

describe('query and hash changes', () => {
  it('asks before a link that only changes the query string', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('edit'));
    fireEvent.click(screen.getByText('query'));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeTruthy();
    expect(router.state.location.search).toBe('');
    fireEvent.click(screen.getByText('Discard'));
    await waitFor(() => expect(router.state.location.search).toBe('?tab=2'));
  });

  it('asks before a link that only changes the hash', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('edit'));
    fireEvent.click(screen.getByText('hash'));
    expect(await screen.findByRole('dialog', { name: 'Discard changes?' })).toBeTruthy();
    expect(router.state.location.hash).toBe('');
  });

  it('lets a clean form change the query string', async () => {
    const router = setup();
    fireEvent.click(screen.getByText('query'));
    await waitFor(() => expect(router.state.location.search).toBe('?tab=2'));
  });
});

describe('beforeunload', () => {
  const fire = () => {
    const event = new Event('beforeunload', { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  it('prompts only while the form is dirty', () => {
    setup();
    expect(fire()).toBe(false);
    fireEvent.click(screen.getByText('edit'));
    expect(fire()).toBe(true);
    fireEvent.click(screen.getByText('revert'));
    expect(fire()).toBe(false);
  });

  it('removes the listener on unmount', () => {
    setup();
    fireEvent.click(screen.getByText('edit'));
    cleanup();
    expect(fire()).toBe(false);
  });
});
