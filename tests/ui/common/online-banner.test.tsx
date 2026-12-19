// The offline/error primitives of P3-5: `useOnline`, `<InlineBanner>` and the failure sentence.
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createRef } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../../src/core/i18n/en';
import { InlineBanner } from '../../../src/ui/common/inline-banner';
import { olFailureKey } from '../../../src/ui/common/ol-failure-text';
import { useOnline } from '../../../src/ui/common/use-online';

function setOnLine(value: boolean) {
  Object.defineProperty(window.navigator, 'onLine', { configurable: true, get: () => value });
  act(() => {
    window.dispatchEvent(new Event(value ? 'online' : 'offline'));
  });
}

afterEach(() => {
  cleanup();
  setOnLine(true);
});

function Probe() {
  return <span data-testid="state">{useOnline() ? 'online' : 'offline'}</span>;
}

describe('useOnline', () => {
  it('follows navigator.onLine and the online/offline events', () => {
    setOnLine(false);
    render(<Probe />);
    expect(screen.getByTestId('state').textContent).toBe('offline');
    setOnLine(true);
    expect(screen.getByTestId('state').textContent).toBe('online');
    setOnLine(false);
    expect(screen.getByTestId('state').textContent).toBe('offline');
  });

  it('removes its listeners on unmount', () => {
    const remove = vi.spyOn(window, 'removeEventListener');
    const { unmount } = render(<Probe />);
    unmount();
    expect(remove).toHaveBeenCalledWith('online', expect.any(Function));
    expect(remove).toHaveBeenCalledWith('offline', expect.any(Function));
    remove.mockRestore();
  });
});

describe('InlineBanner', () => {
  it('shows the message, an optional Retry and extra actions', () => {
    const onRetry = vi.fn();
    render(
      <InlineBanner onRetry={onRetry} actions={<button>Extra</button>} data-testid="b">
        Something failed
      </InlineBanner>,
    );
    expect(screen.getByRole('alert').textContent).toContain('Something failed');
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: 'Extra' })).toBeTruthy();
  });

  it('has no Retry unless asked, takes a custom label, and can be focused by ref', () => {
    const ref = createRef<HTMLDivElement>();
    const { rerender } = render(<InlineBanner ref={ref}>Message</InlineBanner>);
    expect(screen.queryByRole('button')).toBeNull();
    ref.current!.focus();
    expect(document.activeElement).toBe(ref.current);
    rerender(
      <InlineBanner ref={ref} onRetry={() => undefined} retryLabel="Again">
        Message
      </InlineBanner>,
    );
    expect(screen.getByRole('button', { name: 'Again' })).toBeTruthy();
  });
});

describe('olFailureKey', () => {
  it('tells offline, busy and other failures apart', () => {
    expect(t(olFailureKey({ reason: 'network', offline: true }))).toContain('Could not reach');
    expect(olFailureKey({ reason: 'throttled', offline: false })).toBe('bookshelf_ol_busy');
    for (const reason of ['server', 'timeout', 'bad-data', 'not-found', 'aborted'] as const) {
      expect(olFailureKey({ reason, offline: false })).toBe('bookshelf_ol_error');
    }
  });
});
