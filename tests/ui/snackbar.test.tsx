import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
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

  it('runs the action once, also after a double click, and closes', async () => {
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
    fireEvent.click(undo); // still there while the message fades away
    expect(onAction).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(screen.queryByText('Undo')).toBeNull());
  });

  it('replace dismisses the message on screen at once; queued messages still follow', async () => {
    function Replacer() {
      const { notify } = useSnackbar();
      return (
        <>
          <button
            onClick={() => {
              notify('first');
              notify('queued');
            }}
          >
            start
          </button>
          <button onClick={() => notify('urgent', { replace: true })}>go urgent</button>
        </>
      );
    }
    render(
      <SnackbarProvider>
        <Replacer />
      </SnackbarProvider>,
    );
    fireEvent.click(screen.getByText('start'));
    expect(await screen.findByText('first')).toBeTruthy();
    fireEvent.click(screen.getByText('go urgent'));
    // No waiting for an exit transition or the 5 s timer: the new message is there now.
    expect(screen.getByText('urgent')).toBeTruthy();
    expect(screen.queryByText('first')).toBeNull();
    expect(screen.queryByText('queued')).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: 'Close' }));
    await waitFor(() => expect(screen.getByText('queued')).toBeTruthy());
  });

  it('replace on an empty screen just shows the message; a second replace swaps again', async () => {
    function Replacer() {
      const { notify } = useSnackbar();
      return (
        <>
          <button onClick={() => notify('one', { replace: true })}>show one</button>
          <button onClick={() => notify('two', { replace: true })}>show two</button>
        </>
      );
    }
    render(
      <SnackbarProvider>
        <Replacer />
      </SnackbarProvider>,
    );
    fireEvent.click(screen.getByText('show one'));
    expect(await screen.findByText('one')).toBeTruthy();
    fireEvent.click(screen.getByText('show two'));
    expect(screen.getByText('two')).toBeTruthy();
    expect(screen.queryByText('one')).toBeNull();
  });

  it('throws outside the provider', () => {
    const spy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    expect(() => render(<Trigger />)).toThrow(/SnackbarProvider/);
    spy.mockRestore();
  });

  it('takes a message back, on screen or still waiting, and an action can show the next one', async () => {
    const back: (() => void)[] = [];
    const chosen = vi.fn();
    function Asking() {
      const { notify } = useSnackbar();
      const ask = (text: string) =>
        notify(text, {
          secondAction: { label: 'No', onClick: () => notify('no', { replace: true }) },
          action: { label: 'Yes', onClick: chosen },
        });
      return <button onClick={() => back.push(ask('one'), ask('two'), ask('three'))}>ask</button>;
    }
    render(
      <SnackbarProvider>
        <Asking />
      </SnackbarProvider>,
    );
    fireEvent.click(screen.getByText('ask'));
    await screen.findByText('one');
    act(() => {
      back[1]!();
      back[0]!();
    });
    await screen.findByText('three');
    expect(screen.queryByText('two')).toBeNull();
    fireEvent.click(screen.getByText('No'));
    await screen.findByText('no');
    act(() => back[2]!()); // gone already: nothing happens to the one after it
    await new Promise((resolve) => setTimeout(resolve, 400));
    expect(screen.getByText('no')).toBeTruthy();
    expect(chosen).not.toHaveBeenCalled();
  });
});
