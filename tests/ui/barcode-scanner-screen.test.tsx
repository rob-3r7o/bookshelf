import { act, cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from 'vitest';
import type { BarcodeDecoder } from '../../src/ui/barcode-scanner-screen/decoder';

const createDecoderMock = vi.hoisted(() => vi.fn());
vi.mock('../../src/ui/barcode-scanner-screen/create-decoder', () => ({
  createDecoder: createDecoderMock,
}));

import { BarcodeScannerScreen } from '../../src/ui/barcode-scanner-screen/barcode-scanner-screen';
import { activeTrackCount } from '../../src/ui/barcode-scanner-screen/track-registry';

interface FakeTrack {
  readyState: 'live' | 'ended';
  stop: Mock<() => void>;
  getCapabilities: () => Record<string, unknown>;
}

function fakeStream(capabilities: Record<string, unknown> = {}): {
  stream: MediaStream;
  tracks: FakeTrack[];
} {
  const track: FakeTrack = {
    readyState: 'live',
    stop: vi.fn(() => {
      track.readyState = 'ended';
    }),
    getCapabilities: () => capabilities,
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { stream, tracks: [track] };
}

interface FakeDecoder extends BarcodeDecoder {
  decode: Mock<BarcodeDecoder['decode']>;
  dispose: Mock<() => void>;
}

function fakeDecoder(codes: string[][] = []): FakeDecoder {
  const queue = [...codes];
  return {
    kind: 'zxing',
    acceptsBitmaps: true,
    decode: vi.fn(() => Promise.resolve(queue.shift() ?? [])),
    dispose: vi.fn(),
  };
}

function mockGetUserMedia(impl: () => Promise<MediaStream>) {
  const getUserMedia = vi.fn(impl);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  return getUserMedia;
}

beforeEach(() => {
  // jsdom has no canvas; avoid its "not implemented" noise and take the bitmap path.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
    configurable: true,
    value: 640,
  });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
    configurable: true,
    value: 480,
  });
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(() => Promise.resolve({ close: vi.fn() } as unknown as ImageBitmap)),
  );
  // jsdom has no requestVideoFrameCallback: the screen waits for 'playing'.
  vi.spyOn(HTMLMediaElement.prototype, 'addEventListener').mockImplementation(
    (type: string, listener: EventListenerOrEventListenerObject) => {
      if (type === 'playing' && typeof listener === 'function')
        queueMicrotask(() => listener(new Event('playing')));
    },
  );
});

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  createDecoderMock.mockReset();
});

describe('BarcodeScannerScreen', () => {
  it('asks for the rear camera', async () => {
    const { stream } = fakeStream();
    const getUserMedia = mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    expect(getUserMedia).toHaveBeenCalledWith({ video: { facingMode: 'environment' } });
  });

  it('stops every track and disposes the decoder on unmount', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    const decoder = fakeDecoder();
    createDecoderMock.mockResolvedValue(decoder);
    const { unmount } = render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    await waitFor(() => expect(decoder.decode).toHaveBeenCalled());
    expect(activeTrackCount()).toBe(1);

    unmount();

    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(activeTrackCount()).toBe(0);
    await waitFor(() => expect(decoder.dispose).toHaveBeenCalled());
  });

  it('releases the camera when unmounted while the permission prompt is pending', async () => {
    const { stream, tracks } = fakeStream();
    let grant: (s: MediaStream) => void = () => undefined;
    mockGetUserMedia(() => new Promise<MediaStream>((resolve) => (grant = resolve)));
    const decoder = fakeDecoder();
    createDecoderMock.mockResolvedValue(decoder);
    const { unmount } = render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    unmount();
    await act(async () => {
      grant(stream);
      await Promise.resolve();
    });
    expect(tracks[0]?.stop).toHaveBeenCalled();
    await waitFor(() => expect(decoder.dispose).toHaveBeenCalled());
  });

  it('stops everything at the first accepted ISBN and ignores non-book codes', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    const decoder = fakeDecoder([
      [],
      ['4006381333931'],
      ['9780306406158'],
      ['4006381333931', '9780306406157'],
    ]);
    createDecoderMock.mockResolvedValue(decoder);
    const onScanned = vi.fn();
    render(<BarcodeScannerScreen onScanned={onScanned} />);
    await waitFor(() => expect(onScanned).toHaveBeenCalledWith('9780306406157'), { timeout: 3000 });
    expect(onScanned).toHaveBeenCalledTimes(1);
    expect(decoder.decode).toHaveBeenCalledTimes(4);
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(decoder.dispose).toHaveBeenCalled();
  });

  it.each([
    ['NotAllowedError', 'permission-denied'],
    ['NotFoundError', 'no-camera'],
    ['OverconstrainedError', 'no-camera'],
  ])('shows a clear message for %s', async (name, problem) => {
    mockGetUserMedia(() => Promise.reject(new DOMException('nope', name)));
    const decoder = fakeDecoder();
    createDecoderMock.mockResolvedValue(decoder);
    render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    const alert = await screen.findByTestId('scanner-problem');
    expect(alert.dataset.problem).toBe(problem);
    await waitFor(() => expect(decoder.dispose).toHaveBeenCalled());
  });

  it('shows a message and releases the camera when the decoder cannot load', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockRejectedValue(new Error('wasm 404'));
    render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    const alert = await screen.findByTestId('scanner-problem');
    expect(alert.dataset.problem).toBe('decoder-failed');
    expect(tracks[0]?.stop).toHaveBeenCalled();
  });

  it('shows the torch toggle only when the track reports torch', async () => {
    const withTorch = fakeStream({ torch: true });
    mockGetUserMedia(() => Promise.resolve(withTorch.stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    const first = render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    expect(await screen.findByRole('button', { name: /torch/i })).toBeTruthy();
    first.unmount();

    const without = fakeStream({});
    const getUserMedia = mockGetUserMedia(() => Promise.resolve(without.stream));
    render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    await waitFor(() => expect(getUserMedia).toHaveBeenCalled());
    await act(async () => {
      await Promise.resolve();
    });
    expect(screen.queryByRole('button', { name: /torch/i })).toBeNull();
  });

  it('accepts a typed ISBN and rejects an invalid one', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    const onScanned = vi.fn();
    render(<BarcodeScannerScreen onScanned={onScanned} />);
    const input = screen.getByTestId('manual-isbn');

    fireEvent.change(input, { target: { value: '4006381333931' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(onScanned).not.toHaveBeenCalled();

    fireEvent.change(input, { target: { value: '978-0-306-40615-7' } });
    fireEvent.click(screen.getByRole('button', { name: 'Use' }));
    expect(onScanned).toHaveBeenCalledWith('9780306406157');
    await waitFor(() => expect(tracks[0]?.stop).toHaveBeenCalled());
  });

  it('starts scanning when playback began before it started waiting (no later "playing" event)', async () => {
    const { stream } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    const decoder = fakeDecoder();
    createDecoderMock.mockResolvedValue(decoder);
    vi.spyOn(HTMLMediaElement.prototype, 'readyState', 'get').mockReturnValue(4);
    vi.spyOn(HTMLMediaElement.prototype, 'paused', 'get').mockReturnValue(false);
    const listen = vi
      .spyOn(HTMLMediaElement.prototype, 'addEventListener')
      .mockImplementation(() => undefined);
    render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    await waitFor(() => expect(decoder.decode).toHaveBeenCalled());
    // React registers its own media listeners; ours is the one-shot.
    expect(listen).not.toHaveBeenCalledWith('playing', expect.anything(), { once: true });
  });

  it('sends ImageData read through a canvas when the decoder cannot take bitmaps', async () => {
    const { stream } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    const decoder = { ...fakeDecoder(), acceptsBitmaps: false };
    createDecoderMock.mockResolvedValue(decoder);
    const pixels = { width: 640, height: 480, data: new Uint8ClampedArray(4) };
    vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue({
      drawImage: vi.fn(),
      getImageData: vi.fn(() => pixels),
    } as unknown as CanvasRenderingContext2D);
    render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    await waitFor(() => expect(decoder.decode).toHaveBeenCalledWith(pixels));
    expect(createImageBitmap).not.toHaveBeenCalled();
  });

  it('stops the camera and shows an error when the browser cannot capture frames at all', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    vi.stubGlobal('createImageBitmap', undefined);
    render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    const alert = await screen.findByTestId('scanner-problem');
    expect(alert.dataset.problem).toBe('capture-failed');
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(screen.getByTestId('manual-isbn')).toBeTruthy();
  });

  it('gives up after repeated capture failures instead of retrying forever', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    const decoder = fakeDecoder();
    createDecoderMock.mockResolvedValue(decoder);
    vi.stubGlobal(
      'createImageBitmap',
      vi.fn(() => Promise.reject(new Error('capture broke'))),
    );
    render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    const alert = await screen.findByTestId('scanner-problem', undefined, { timeout: 4000 });
    expect(alert.dataset.problem).toBe('capture-failed');
    expect(tracks[0]?.stop).toHaveBeenCalled();
    expect(decoder.dispose).toHaveBeenCalled();
    expect(decoder.decode).not.toHaveBeenCalled();
  });

  it('aborts decoder loading on unmount even if the decoder never settles', () => {
    const { stream } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockReturnValue(new Promise(() => undefined));
    const { unmount } = render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    const options = createDecoderMock.mock.calls[0]?.[0] as { signal: AbortSignal };
    expect(options.signal.aborted).toBe(false);
    unmount();
    expect(options.signal.aborted).toBe(true);
  });

  it('releases the camera before calling onClose', async () => {
    const { stream, tracks } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    let stoppedAtClose: boolean | undefined;
    const onClose = vi.fn(() => {
      stoppedAtClose = tracks[0]?.stop.mock.calls.length === 1;
    });
    render(<BarcodeScannerScreen onScanned={vi.fn()} onClose={onClose} />);
    await waitFor(() => expect(activeTrackCount()).toBe(1));
    fireEvent.click(screen.getByRole('button', { name: 'Close scanner' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(stoppedAtClose).toBe(true);
  });

  it('removes the pending "playing" listener when closed before the first frame', async () => {
    const { stream } = fakeStream();
    mockGetUserMedia(() => Promise.resolve(stream));
    createDecoderMock.mockResolvedValue(fakeDecoder());
    const added: [string, EventListenerOrEventListenerObject][] = [];
    // The scanner's own one-shot listener never fires in this test.
    vi.spyOn(HTMLMediaElement.prototype, 'addEventListener').mockImplementation(
      (type: string, listener: EventListenerOrEventListenerObject, options?: unknown) => {
        if (type === 'playing' && typeof options === 'object' && options !== null) {
          added.push([type, listener]);
        }
      },
    );
    const removed = vi.spyOn(HTMLMediaElement.prototype, 'removeEventListener');
    const { unmount } = render(<BarcodeScannerScreen onScanned={vi.fn()} />);
    await waitFor(() => expect(added).toHaveLength(1));
    unmount();
    expect(removed).toHaveBeenCalledWith('playing', added[0]?.[1]);
  });
});
