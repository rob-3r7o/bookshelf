// A fake camera, decoder and video for the scanner tests (jsdom has none of them).
import { vi, type Mock } from 'vitest';
import type { BarcodeDecoder } from '../../../src/ui/barcode-scanner-screen/decoder';

export interface FakeTrack {
  readyState: 'live' | 'ended';
  stop: Mock<() => void>;
  getCapabilities: () => Record<string, unknown>;
  getSettings: () => Record<string, unknown>;
  applyConstraints: Mock<(c: unknown) => Promise<void>>;
}

export function fakeStream(capabilities: Record<string, unknown> = {}): {
  stream: MediaStream;
  tracks: FakeTrack[];
} {
  const track: FakeTrack = {
    readyState: 'live',
    stop: vi.fn(() => {
      track.readyState = 'ended';
    }),
    getCapabilities: () => capabilities,
    getSettings: () => ({}),
    applyConstraints: vi.fn(() => Promise.resolve()),
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  return { stream, tracks: [track] };
}

export interface FakeDecoder extends BarcodeDecoder {
  decode: Mock<BarcodeDecoder['decode']>;
  dispose: Mock<() => void>;
}

/** Answers each frame with the next list of codes, then with nothing. */
export function fakeDecoder(codes: string[][] = []): FakeDecoder {
  const queue = [...codes];
  return {
    kind: 'zxing',
    acceptsBitmaps: true,
    decode: vi.fn(() => Promise.resolve(queue.shift() ?? [])),
    dispose: vi.fn(),
  };
}

export function mockGetUserMedia(impl: () => Promise<MediaStream>) {
  const getUserMedia = vi.fn(impl);
  Object.defineProperty(navigator, 'mediaDevices', {
    configurable: true,
    value: { getUserMedia },
  });
  return getUserMedia;
}

/** jsdom has no canvas, no media playback and no video size; this gives the scanner a picture. */
export function stubVideoEnvironment(size = { width: 640, height: 480 }) {
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
  vi.spyOn(HTMLMediaElement.prototype, 'play').mockResolvedValue(undefined);
  Object.defineProperty(HTMLVideoElement.prototype, 'videoWidth', {
    configurable: true,
    value: size.width,
  });
  Object.defineProperty(HTMLVideoElement.prototype, 'videoHeight', {
    configurable: true,
    value: size.height,
  });
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(() => Promise.resolve({ close: vi.fn() } as unknown as ImageBitmap)),
  );
}

/** Makes `document.visibilityState` settable. Returns a function that fires the change event. */
export function stubVisibility() {
  let state: DocumentVisibilityState = 'visible';
  Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
  return (next: DocumentVisibilityState) => {
    state = next;
    document.dispatchEvent(new Event('visibilitychange'));
  };
}
