// The scanner dialog (plans/phase-3.md contract 9) with a fake camera and decoder, inside a data
// router: opening and closing, the camera lifecycle as seen from the dialog, the manual field, the
// hint, browser Back and focus return.
import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { useState } from 'react';
import { createMemoryRouter, RouterProvider, useNavigate } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { t } from '../../src/core/i18n/en';

const createDecoderMock = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/barcode-scanner-screen/create-decoder', () => ({
  createDecoder: createDecoderMock,
}));

import { HINT_AFTER_MS, ScannerDialog } from '../../src/ui/barcode-scanner-screen/scanner-dialog';
import {
  hasDialogMarker,
  useStaleDialogHistory,
} from '../../src/ui/barcode-scanner-screen/use-dialog-history';
import { activeTrackCount } from '../../src/ui/barcode-scanner-screen/track-registry';
import {
  fakeDecoder,
  fakeStream,
  mockGetUserMedia,
  stubVideoEnvironment,
  stubVisibility,
} from './helpers/scanner-fakes';

const ISBN = '9780306406157';

interface PageProps {
  initialOpen?: boolean;
  onScanned?: (isbn: string) => void;
  onClose?: () => void;
  /** Remove the trigger while the dialog is open (a menu item that closed its menu). */
  hideTriggerWhenOpen?: boolean;
  /** Close and go to /next when a code arrives, like the home add menu will. */
  navigateOnScan?: boolean;
}

function Page({
  initialOpen = true,
  onScanned,
  onClose,
  hideTriggerWhenOpen,
  navigateOnScan,
  firstMount,
}: PageProps & { firstMount: { current: boolean } }) {
  // Only the first mount starts open: coming Back to the page must not open it again.
  const [open, setOpen] = useState(() => {
    const start = firstMount.current && initialOpen;
    firstMount.current = false;
    return start;
  });
  const navigate = useNavigate();
  return (
    <>
      <h1 id="heading" tabIndex={-1}>
        Page
      </h1>
      <button id="fallback">Fallback</button>
      {!(hideTriggerWhenOpen && open) && (
        <button data-testid="trigger" onClick={() => setOpen(true)}>
          Scan
        </button>
      )}
      <ScannerDialog
        open={open}
        onScanned={(isbn) => {
          onScanned?.(isbn);
          if (navigateOnScan) {
            setOpen(false);
            void navigate('/next');
          }
        }}
        onClose={() => {
          onClose?.();
          setOpen(false);
        }}
        returnFocusTo={() => document.getElementById('fallback')}
      />
    </>
  );
}

function renderDialog(props: PageProps = {}, entries = ['/prev', '/']) {
  const firstMount = { current: true };
  const router = createMemoryRouter(
    [
      { path: '/', element: <Page {...props} firstMount={firstMount} /> },
      { path: '/a', element: <p>Older page</p> },
      { path: '/next', element: <p>Next page</p> },
      { path: '/prev', element: <p>Previous page</p> },
    ],
    { initialEntries: entries, initialIndex: entries.length - 1 },
  );
  const utils = render(<RouterProvider router={router} />);
  return { router, ...utils };
}

const closeButton = () => screen.getByRole('button', { name: t('bookshelf_scanner_close') });
const manualField = () => screen.getByTestId('manual-isbn');

beforeEach(() => {
  stubVideoEnvironment();
  // jsdom has no requestVideoFrameCallback: the scanner waits for 'playing'.
  vi.spyOn(HTMLMediaElement.prototype, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'playing' && typeof listener === 'function')
        queueMicrotask(() => listener(new Event('playing')));
    },
  );
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  createDecoderMock.mockReset();
});

describe('camera', () => {
  it('asks for the rear camera and shows the title and the preview', async () => {
    const { stream } = fakeStream();
    const getUserMedia = mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    renderDialog();
    expect(screen.getByRole('dialog', { name: t('add_scan') })).toBeTruthy();
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' } });
    expect(screen.getByTestId('scanner-video')).toBeTruthy();
    expect(screen.getByTestId('scanner-viewfinder')).toBeTruthy();
  });

  it('delivers the first accepted ISBN once, stops everything and ignores non-book codes', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    const decoder = fakeDecoder([
      [],
      ['4006381333931'],
      ['9780306406158'],
      ['4006381333931', ISBN],
      [ISBN],
    ]);
    createDecoderMock.mockResolvedValue(decoder);
    const onScanned = vi.fn();
    renderDialog({ onScanned });
    await waitFor(() => expect(onScanned).toHaveBeenCalledWith(ISBN), { timeout: 3000 });
    expect(onScanned).toHaveBeenCalledTimes(1);
    expect(decoder.decode).toHaveBeenCalledTimes(4);
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(activeTrackCount()).toBe(0);
    await waitFor(() => expect(decoder.dispose).toHaveBeenCalled());
    expect(screen.getByTestId('scanner-status').textContent).toBe(
      t('bookshelf_scanner_scanned', [ISBN]),
    );
  });

  it('stops every track and disposes the decoder on unmount', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    const decoder = fakeDecoder();
    createDecoderMock.mockResolvedValue(decoder);
    const { unmount } = renderDialog();
    await waitFor(() => expect(decoder.decode).toHaveBeenCalled());
    expect(activeTrackCount()).toBe(1);
    unmount();
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(activeTrackCount()).toBe(0);
    await waitFor(() => expect(decoder.dispose).toHaveBeenCalled());
  });

  it('releases the camera when closed, before the closing animation ends', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    renderDialog();
    await waitFor(() => expect(activeTrackCount()).toBe(1));
    fireEvent.click(closeButton());
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(activeTrackCount()).toBe(0);
  });

  it('releases the camera when unmounted while the permission prompt is pending', async () => {
    const { stream, tracks } = fakeStream();
    let grant: (s: MediaStream) => void = () => undefined;
    mockGetUserMedia(() => new Promise<MediaStream>((resolve) => (grant = resolve)));
    const decoder = fakeDecoder();
    createDecoderMock.mockResolvedValue(decoder);
    const { unmount } = renderDialog();
    unmount();
    await act(async () => {
      grant(stream);
      await Promise.resolve();
    });
    expect(tracks[0]?.stop).toHaveBeenCalled();
    await waitFor(() => expect(decoder.dispose).toHaveBeenCalled());
  });

  it('ignores a permission answer that comes after the dialog was closed', async () => {
    const { stream, tracks } = fakeStream();
    let grant: (s: MediaStream) => void = () => undefined;
    mockGetUserMedia(() => new Promise<MediaStream>((resolve) => (grant = resolve)));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    const onScanned = vi.fn();
    renderDialog({ onScanned });
    fireEvent.click(closeButton());
    await act(async () => {
      grant(stream);
      await Promise.resolve();
    });
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(activeTrackCount()).toBe(0);
    expect(onScanned).not.toHaveBeenCalled();
  });

  it('aborts decoder loading on unmount even if the decoder never settles', () => {
    const { stream } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockReturnValue(new Promise(() => undefined));
    const { unmount } = renderDialog();
    const options = createDecoderMock.mock.calls[0]?.[0] as { signal: AbortSignal };
    expect(options.signal.aborted).toBe(false);
    unmount();
    expect(options.signal.aborted).toBe(true);
  });

  it('stops the camera when the page is hidden and restarts it when shown', async () => {
    const setVisibility = stubVisibility();
    const { stream } = fakeStream();
    const getUserMedia = mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    renderDialog();
    await waitFor(() => expect(activeTrackCount()).toBe(1));
    act(() => setVisibility('hidden'));
    expect(activeTrackCount()).toBe(0);
    act(() => setVisibility('visible'));
    await waitFor(() => expect(getUserMedia).toHaveBeenCalledTimes(2));
  });

  it('shows the torch toggle only when the track reports torch', async () => {
    const withTorch = fakeStream({ torch: true });
    mockGetUserMedia(() => Promise.resolve(withTorch.stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    const first = renderDialog();
    const toggle = await screen.findByRole('button', { name: t('bookshelf_scanner_torch_on') });
    fireEvent.click(toggle);
    const off = await screen.findByRole('button', { name: t('bookshelf_scanner_torch_off') });
    // "Turn torch off, pressed" would say two things.
    expect(off.hasAttribute('aria-pressed')).toBe(false);
    expect(withTorch.tracks[0]?.applyConstraints).toHaveBeenCalledWith({
      advanced: [{ torch: true }],
    });
    first.unmount();

    const without = fakeStream({});
    const getUserMedia = mockGetUserMedia(() => Promise.resolve(without.stream));
    renderDialog();
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: /torch/i })).toBeNull();
  });

  it('sends ImageData read through a canvas when the decoder cannot take bitmaps', async () => {
    const { stream } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    const decoder = { ...fakeDecoder(), acceptsBitmaps: false };
    createDecoderMock.mockResolvedValue(decoder);
    const pixels = { width: 512, height: 384, data: new Uint8ClampedArray(4) };
    const drawImage = vi.fn();
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage,
      getImageData: vi.fn(() => pixels),
    } as unknown as CanvasRenderingContext2D);
    renderDialog();
    await waitFor(() => expect(decoder.decode).toHaveBeenCalledWith(pixels));
    expect(createImageBitmap).not.toHaveBeenCalled();
    // Only the central 80 % of the 640×480 frame is drawn.
    expect(drawImage).toHaveBeenCalledWith(expect.anything(), 64, 48, 512, 384, 0, 0, 512, 384);
  });
});

describe('without a camera', () => {
  it.each([
    ['NotAllowedError', 'permission-denied', 'bookshelf_scanner_permission_denied'],
    ['NotFoundError', 'no-camera', 'bookshelf_scanner_no_camera'],
    ['OverconstrainedError', 'no-camera', 'bookshelf_scanner_no_camera'],
  ] as const)(
    '%s: the instruction is shown and the ISBN field is focused',
    async (name, problem, key) => {
      mockGetUserMedia(() => Promise.reject(new DOMException('nope', name)));
      const decoder = fakeDecoder();
      createDecoderMock.mockResolvedValue(decoder);
      renderDialog();
      const alert = await screen.findByTestId('scanner-problem');
      expect(alert.dataset.problem).toBe(problem);
      expect(alert.textContent).toContain(t(key));
      await waitFor(() => expect(document.activeElement).toBe(manualField()));
      // There is no "open settings" action on the web.
      expect(screen.queryByText(/open settings/i)).toBeNull();
      // The form comes right after the message, and the preview is out of the way.
      expect(
        alert.compareDocumentPosition(manualField()) & Node.DOCUMENT_POSITION_FOLLOWING,
      ).toBeTruthy();
      expect(screen.getByTestId('scanner-video').parentElement?.style.display || '').toBe('');
      await waitFor(() => expect(decoder.dispose).toHaveBeenCalled());
    },
  );

  it('a browser without camera support (no mediaDevices) foregrounds the field too', async () => {
    Object.defineProperty(navigator, 'mediaDevices', { configurable: true, value: undefined });
    createDecoderMock.mockResolvedValue(fakeDecoder());
    renderDialog();
    const alert = await screen.findByTestId('scanner-problem');
    expect(alert.dataset.problem).toBe('unsupported');
    await waitFor(() => expect(document.activeElement).toBe(manualField()));
  });

  it('a typed ISBN is delivered without a camera', async () => {
    mockGetUserMedia(() => Promise.reject(new DOMException('nope', 'NotFoundError')));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    const onScanned = vi.fn();
    renderDialog({ onScanned });
    await screen.findByTestId('scanner-problem');
    fireEvent.change(manualField(), { target: { value: '978-0-306-40615-7' } });
    fireEvent.submit(manualField().closest('form') as HTMLFormElement);
    expect(onScanned).toHaveBeenCalledWith(ISBN);
  });

  it('"Try again" asks for the camera again', async () => {
    const getUserMedia = mockGetUserMedia(() =>
      Promise.reject(new DOMException('nope', 'NotAllowedError')),
    );
    createDecoderMock.mockResolvedValue(fakeDecoder());
    renderDialog();
    await screen.findByTestId('scanner-problem');
    const fresh = fakeStream();
    getUserMedia.mockImplementation(() => Promise.resolve(fresh.stream));
    fireEvent.click(screen.getByRole('button', { name: t('try_again') }));
    await waitFor(() => expect(screen.queryByTestId('scanner-problem')).toBeNull());
    expect(activeTrackCount()).toBe(1);
  });

  it('shows a message and releases the camera when the decoder cannot load', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockRejectedValue(new Error('wasm 404'));
    renderDialog();
    const alert = await screen.findByTestId('scanner-problem');
    expect(alert.dataset.problem).toBe('decoder-failed');
    expect(tracks[0]?.stop).toHaveBeenCalled();
    await waitFor(() => expect(document.activeElement).toBe(manualField()));
  });
});

describe('manual ISBN', () => {
  it('accepts a typed ISBN once and rejects an invalid one', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    const onScanned = vi.fn();
    renderDialog({ onScanned });
    const use = screen.getByRole('button', { name: t('bookshelf_scanner_use') });

    fireEvent.change(manualField(), { target: { value: '4006381333931' } });
    fireEvent.click(use);
    expect(onScanned).not.toHaveBeenCalled();
    expect(screen.getByText(t('bookshelf_scanner_invalid_isbn'))).toBeTruthy();

    fireEvent.change(manualField(), { target: { value: '978-0-306-40615-7' } });
    fireEvent.click(use);
    fireEvent.click(use);
    expect(onScanned).toHaveBeenCalledTimes(1);
    expect(onScanned).toHaveBeenCalledWith(ISBN);
    await waitFor(() => expect(tracks[0]?.stop).toHaveBeenCalled());
  });

  it('Enter in the field submits it', () => {
    mockGetUserMedia(() => Promise.resolve(fakeStream().stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    const onScanned = vi.fn();
    renderDialog({ onScanned });
    fireEvent.change(manualField(), { target: { value: ISBN } });
    fireEvent.submit(manualField().closest('form') as HTMLFormElement);
    expect(onScanned).toHaveBeenCalledWith(ISBN);
  });
});

describe('status and hint', () => {
  it('announces scanning, in a polite live region, and the hint after 20 s without a read', async () => {
    vi.useFakeTimers();
    mockGetUserMedia(() => Promise.resolve(fakeStream().stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    renderDialog();
    const region = screen.getByRole('status');
    expect(region.getAttribute('aria-live')).toBe('polite');
    await act(async () => {
      await vi.advanceTimersByTimeAsync(500);
    });
    expect(region.textContent).toContain(t('bookshelf_scanner_scanning'));
    expect(screen.queryByTestId('scanner-hint')).toBeNull();

    await act(async () => {
      await vi.advanceTimersByTimeAsync(HINT_AFTER_MS - 1000);
    });
    expect(screen.queryByTestId('scanner-hint')).toBeNull();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(1500);
    });
    expect(screen.getByTestId('scanner-hint').textContent).toBe(t('bookshelf_scanner_hint'));
    expect(region.contains(screen.getByTestId('scanner-hint'))).toBe(true);
  });

  it('shows no hint when a code is read in time', async () => {
    vi.useFakeTimers();
    mockGetUserMedia(() => Promise.resolve(fakeStream().stream));
    createDecoderMock.mockResolvedValue(fakeDecoder([[], [ISBN]]));
    const onScanned = vi.fn();
    renderDialog({ onScanned });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(HINT_AFTER_MS + 1000);
    });
    expect(onScanned).toHaveBeenCalledTimes(1);
    expect(screen.queryByTestId('scanner-hint')).toBeNull();
  });
});

describe('dismissal and history', () => {
  beforeEach(() => {
    mockGetUserMedia(() => Promise.resolve(fakeStream().stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
  });

  const marked = (router: ReturnType<typeof renderDialog>['router']) =>
    hasDialogMarker(router.state.location.state);

  it('opening pushes a marker entry on the same URL', async () => {
    const { router } = renderDialog();
    await waitFor(() => expect(marked(router)).toBe(true));
    expect(router.state.location.pathname).toBe('/');
  });

  it('browser Back closes the dialog and stays on the page', async () => {
    const onClose = vi.fn();
    const { router } = renderDialog({ onClose });
    await waitFor(() => expect(marked(router)).toBe(true));
    await act(async () => {
      await router.navigate(-1);
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(router.state.location.pathname).toBe('/');
    expect(marked(router)).toBe(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(activeTrackCount()).toBe(0);
  });

  it.each([
    ['the close button', () => fireEvent.click(closeButton())],
    ['Esc', () => fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' })],
  ])('%s closes it and takes the marker entry away', async (_name, close) => {
    const onClose = vi.fn();
    const { router } = renderDialog({ onClose });
    await waitFor(() => expect(marked(router)).toBe(true));
    act(() => {
      close();
    });
    expect(onClose).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(marked(router)).toBe(false));
    expect(router.state.location.pathname).toBe('/');
    // Back leaves the page, not a leftover marker.
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/prev');
  });

  it('opening it again after Back pushes a fresh marker', async () => {
    const { router } = renderDialog();
    await waitFor(() => expect(marked(router)).toBe(true));
    await act(async () => {
      await router.navigate(-1);
    });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    fireEvent.click(screen.getByTestId('trigger'));
    await waitFor(() => expect(marked(router)).toBe(true));
    expect(screen.getByRole('dialog')).toBeTruthy();
  });

  it('Search dismiss then Forward requests only one Back for the stale marker', async () => {
    function SearchHost() {
      const [open, setOpen] = useState(true);
      useStaleDialogHistory(open);
      return (
        <>
          <h1>Search</h1>
          <ScannerDialog open={open} onScanned={() => undefined} onClose={() => setOpen(false)} />
        </>
      );
    }
    const router = createMemoryRouter(
      [
        { path: '/prev', element: <p>Previous page</p> },
        { path: '/add/search', element: <SearchHost /> },
      ],
      { initialEntries: ['/prev', '/add/search'], initialIndex: 1 },
    );
    render(<RouterProvider router={router} />);
    await waitFor(() => expect(marked(router)).toBe(true));
    fireEvent.click(closeButton());
    await waitFor(() => expect(marked(router)).toBe(false));
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());

    // Keep a browser-style POP pending so both the host subscription and retained dialog effect
    // have a chance to request cleanup for the same Forward entry.
    const originalNavigate = router.navigate.bind(router);
    let releaseBack: () => void = () => undefined;
    const back = vi.spyOn(router, 'navigate').mockImplementation((to, options) => {
      if ((to as unknown as number) !== -1) return originalNavigate(to, options);
      return new Promise<void>((resolve) => {
        releaseBack = () => {
          void originalNavigate(-1).then(resolve);
        };
      });
    });
    const oldState: unknown = window.history.state;
    window.history.replaceState({ idx: 2, usr: { bookshelfDialog: true } }, '');
    try {
      await act(async () => {
        await router.navigate(1);
      });
      await waitFor(() =>
        expect(back.mock.calls.filter(([to]) => (to as unknown as number) === -1)).toHaveLength(1),
      );
      expect(marked(router)).toBe(true);
      expect(router.state.location.pathname).toBe('/add/search');
      act(() => {
        releaseBack();
      });
      await waitFor(() => expect(marked(router)).toBe(false));
      expect(router.state.location.pathname).toBe('/add/search');
      expect(back.mock.calls.filter(([to]) => (to as unknown as number) === -1)).toHaveLength(1);
    } finally {
      window.history.replaceState(oldState, '');
    }
  });

  it('a navigation away while it is open replaces the marker entry', async () => {
    const onClose = vi.fn();
    const { router } = renderDialog({ onClose });
    await waitFor(() => expect(marked(router)).toBe(true));
    await act(async () => {
      await router.navigate('/next');
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/next'));
    expect(marked(router)).toBe(false);
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(activeTrackCount()).toBe(0);
    // History is [/prev, /, /next]: no marker entry left in between.
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/');
    expect(marked(router)).toBe(false);
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
  });

  it('closing and navigating in the same step (a scan result) leaves no marker', async () => {
    const onScanned = vi.fn();
    const { router } = renderDialog({ navigateOnScan: true, onScanned });
    await waitFor(() => expect(marked(router)).toBe(true));
    fireEvent.change(manualField(), { target: { value: ISBN } });
    fireEvent.submit(manualField().closest('form') as HTMLFormElement);
    await waitFor(() => expect(router.state.location.pathname).toBe('/next'));
    expect(onScanned).toHaveBeenCalledTimes(1);
    expect(marked(router)).toBe(false);
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/');
    expect(marked(router)).toBe(false);
  });

  it('a move away that the dialog did not start leaves the destination current', async () => {
    // [/a, /prev, /, marker]: Back twice lands on /prev; unmounting must not step back again.
    const { router } = renderDialog({}, ['/a', '/prev', '/']);
    await waitFor(() => expect(marked(router)).toBe(true));
    await act(async () => {
      await router.navigate(-2);
    });
    await waitFor(() => expect(router.state.location.pathname).toBe('/prev'));
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(router.state.location.pathname).toBe('/prev');
    expect(marked(router)).toBe(false);
    expect(activeTrackCount()).toBe(0);
    // /a is still one step back: nothing went back on its own.
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/a');
  });

  it('unmounting before the marker push has landed undoes the push when it lands', async () => {
    // A loader that is slow on its second run only keeps the push on its way.
    let release: () => void = () => undefined;
    let loads = 0;
    const router = createMemoryRouter(
      [
        {
          path: '/',
          loader: () =>
            ++loads !== 2 ? null : new Promise<null>((resolve) => (release = () => resolve(null))),
          element: <Page firstMount={{ current: true }} />,
          HydrateFallback: () => null,
        },
        { path: '/prev', element: <p>Previous page</p> },
      ],
      { initialEntries: ['/prev', '/'], initialIndex: 1 },
    );
    const { unmount } = render(<RouterProvider router={router} />);
    await waitFor(() => expect(router.state.initialized).toBe(true));
    await waitFor(() => expect(router.state.navigation.state).toBe('loading'));
    expect(marked(router)).toBe(false); // the push is on its way
    unmount();
    await act(async () => {
      await Promise.resolve();
      release(); // now it lands, with nobody left to own it
      await new Promise((resolve) => setTimeout(resolve, 50));
    });
    expect(marked(router)).toBe(false);
    expect(router.state.location.pathname).toBe('/');
    // [/prev, /]: the page entry is the one on top again.
    await act(async () => {
      await router.navigate(-1);
    });
    expect(router.state.location.pathname).toBe('/prev');
  });

  it('unmounting while open takes the marker entry away', async () => {
    const router = createMemoryRouter(
      [
        { path: '/', element: <Toggle /> },
        { path: '/prev', element: <p>Previous</p> },
      ],
      { initialEntries: ['/prev', '/'], initialIndex: 1 },
    );
    function Toggle() {
      const [shown, setShown] = useState(true);
      return (
        <>
          <button onClick={() => setShown(false)}>remove</button>
          {shown && <Page firstMount={{ current: true }} />}
        </>
      );
    }
    render(<RouterProvider router={router} />);
    await waitFor(() => expect(marked(router)).toBe(true));
    fireEvent.click(screen.getByText('remove'));
    await waitFor(() => expect(marked(router)).toBe(false));
    expect(router.state.location.pathname).toBe('/');
    expect(activeTrackCount()).toBe(0);
  });
});

describe('focus', () => {
  beforeEach(() => {
    mockGetUserMedia(() => Promise.resolve(fakeStream().stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
  });

  it('is trapped in the dialog while it is open', async () => {
    renderDialog({ initialOpen: false });
    fireEvent.click(screen.getByTestId('trigger'));
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
  });

  it('returns to the trigger when the dialog closes', async () => {
    renderDialog({ initialOpen: false });
    const trigger = screen.getByTestId('trigger');
    trigger.focus();
    fireEvent.click(trigger);
    const dialog = await screen.findByRole('dialog');
    await waitFor(() => expect(dialog.contains(document.activeElement)).toBe(true));
    fireEvent.click(closeButton());
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(trigger);
  });

  it('goes to the fallback element when the trigger is gone', async () => {
    renderDialog({ initialOpen: false, hideTriggerWhenOpen: true });
    const trigger = screen.getByTestId('trigger');
    trigger.focus();
    fireEvent.click(trigger);
    await screen.findByRole('dialog');
    expect(screen.queryByTestId('trigger')).toBeNull();
    fireEvent.keyDown(screen.getByRole('dialog'), { key: 'Escape' });
    await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
    expect(document.activeElement).toBe(document.getElementById('fallback'));
  });

  describe('unmounted while open', () => {
    function Host({ removeOpener }: { removeOpener: boolean }) {
      const [shown, setShown] = useState(true);
      const [open, setOpen] = useState(false);
      return (
        <>
          <button id="fallback">Fallback</button>
          {!(removeOpener && !shown) && (
            <button data-testid="trigger" onClick={() => setOpen(true)}>
              Scan
            </button>
          )}
          <button data-testid="remove" onClick={() => setShown(false)}>
            Remove
          </button>
          {shown && (
            <ScannerDialog
              open={open}
              onScanned={() => undefined}
              onClose={() => setOpen(false)}
              returnFocusTo={() => document.getElementById('fallback')}
            />
          )}
        </>
      );
    }
    const renderHost = (removeOpener: boolean) =>
      render(
        <RouterProvider
          router={createMemoryRouter([
            { path: '/', element: <Host removeOpener={removeOpener} /> },
          ])}
        />,
      );

    it('gives focus back to the opener', async () => {
      renderHost(false);
      const trigger = screen.getByTestId('trigger');
      trigger.focus();
      fireEvent.click(trigger);
      await screen.findByRole('dialog');
      fireEvent.click(screen.getByTestId('remove'));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(trigger));
    });

    it('gives focus to the fallback when the opener is gone too', async () => {
      renderHost(true);
      const trigger = screen.getByTestId('trigger');
      trigger.focus();
      fireEvent.click(trigger);
      await screen.findByRole('dialog');
      fireEvent.click(screen.getByTestId('remove'));
      await waitFor(() => expect(screen.queryByRole('dialog')).toBeNull());
      await waitFor(() => expect(document.activeElement).toBe(document.getElementById('fallback')));
    });
  });
});
