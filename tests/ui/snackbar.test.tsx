import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { useSnackbar } from '../../src/ui/app-shell/snackbar-context';
import { SnackbarProvider } from '../../src/ui/app-shell/snackbar-provider';

afterEach(cleanup);

function Trigger({ onAction }: { onAction?: () => void }) {
  const { notify } = useSnackbar();
  return (
    <>
      <button
        onClick={() => {
          notify('first');
          notify('second', onAction ? { action: { label: 'Undo', onClick: onAction } } : {});
        }}
      >
        go
      </button>
    </>
  );
}

describe('snackbar queue', () => {
  it('shows messages one at a time, in order', async () => {
    render(
      <SnackbarProvider>
        <Trigger />
      </SnackbarProvider>,
    );
    fireEvent.click(screen.getByText('go'));
    expect(await screen.findByText('first')).toBeTruthy();
    expect(screen.queryByText('second')).toBeNull();
    fireEvent.click(screen.getAllByRole('button', { name: 'Close' })[0]!);
    await waitFor(() => expect(screen.getByText('second')).toBeTruthy());
    expect(screen.queryByText('first')).toBeNull();
  });

  it('runs the action and closes', async () => {
    const onAction = vi.fn();
    render(
      <SnackbarProvider>
        <Trigger onAction={onAction} />
      </SnackbarProvider>,
    );
    fireEvent.click(screen.getByText('go'));
    fireEvent.click(await screen.findByRole('button', { name: 'Close' }));
    const undo = await screen.findByText('Undo');
    fireEvent.click(undo);
    expect(onAction).toHaveBeenCalledTimes(1);
  });

  it('throws outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Trigger />)).toThrow(/SnackbarProvider/);
    spy.mockRestore();
  });
});
