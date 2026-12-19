// The scanner's camera session with a fake camera, decoder and video.
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  CameraSession,
  FRAME_INTERVAL_MS,
  type ScannerProblem,
  type SessionOptions,
  type SessionState,
} from '../../src/ui/barcode-scanner-screen/camera-session';
import { activeTrackCount } from '../../src/ui/barcode-scanner-screen/track-registry';
import { fakeDecoder, fakeStream, stubVisibility, type FakeDecoder } from './helpers/scanner-fakes';

const ISBN = '9780306406157';

function fakeVideo(width = 1280, height = 720) {
  return {
    srcObject: null as MediaStream | null,
    videoWidth: width,
    videoHeight: height,
    readyState: 4,
    paused: false,
    play: vi.fn(() => Promise.resolve()),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  };
}

type Harness = ReturnType<typeof setup>;

function setup(overrides: Partial<SessionOptions> & { decoder?: FakeDecoder } = {}) {
  const video = fakeVideo();
  const decoder = overrides.decoder ?? fakeDecoder();
  const streams: ReturnType<typeof fakeStream>[] = [];
  const openCamera = vi.fn(() => {
    const made = fakeStream();
    streams.push(made);
    return Promise.resolve(made.stream);
  });
  const codes: string[] = [];
  const states: SessionState[] = [];
  const problems: ScannerProblem[] = [];
  const session = new CameraSession({
    getVideo: () => video as unknown as HTMLVideoElement,
    onCode: (isbn) => codes.push(isbn),
    onState: (s) => states.push(s),
    onProblem: (p) => problems.push(p),
    openCamera,
    makeDecoder: () => Promise.resolve(decoder),
    ...overrides,
  });
  return { session, video, decoder, streams, openCamera, codes, states, problems };
}

const flush = () => vi.advanceTimersByTimeAsync(FRAME_INTERVAL_MS + 1);
const lastState = (h: Harness) => h.states[h.states.length - 1];

let setVisibility: ReturnType<typeof stubVisibility>;

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubGlobal(
    'createImageBitmap',
    vi.fn(() => Promise.resolve({ close: vi.fn() } as unknown as ImageBitmap)),
  );
  setVisibility = stubVisibility();
  // jsdom has no canvas; avoid its "not implemented" noise and take the bitmap path.
  vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
});

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe('CameraSession', () => {
  it('reads frames and goes to "scanning"', async () => {
    const h = setup();
    h.session.start();
    await flush();
    expect(h.states).toContain('starting');
    expect(lastState(h)).toBe('scanning');
    expect(h.decoder.decode).toHaveBeenCalled();
    expect(h.video.srcObject).toBe(h.streams[0]?.stream);
    h.session.dispose();
  });

  it('decodes only the central 80 % of the frame', async () => {
    const h = setup();
    h.session.start();
    await flush();
    // 1280×720 video: the region is x 128, y 72, 1024×576.
    expect(createImageBitmap).toHaveBeenCalledWith(h.video, 128, 72, 1024, 576, {
      resizeWidth: 1024,
      resizeHeight: 576,
    });
    h.session.dispose();
  });

  it('start while running opens no second camera', async () => {
    const h = setup();
    h.session.start();
    h.session.start();
    await flush();
    expect(h.openCamera).toHaveBeenCalledTimes(1);
    h.session.dispose();
  });

  describe('single delivery', () => {
    it('delivers the first accepted code once, ignoring non-book codes', async () => {
      const decoder = fakeDecoder([[], ['4006381333931'], [ISBN, ISBN], [ISBN]]);
      const h = setup({ decoder });
      h.session.start();
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.codes).toEqual([ISBN]);
      expect(decoder.decode).toHaveBeenCalledTimes(3); // the loop stopped at the first accepted code
      expect(h.session.isDisposed).toBe(true);
    });

    it('a typed code after a scanned one is not delivered', async () => {
      const h = setup({ decoder: fakeDecoder([[ISBN]]) });
      h.session.start();
      await vi.advanceTimersByTimeAsync(500);
      expect(h.session.submit('9781492052203')).toBe(false);
      expect(h.codes).toEqual([ISBN]);
    });

    it('a scanned code after a typed one is not delivered', async () => {
      const h = setup({ decoder: fakeDecoder([[], [], [], [ISBN]]) });
      h.session.start();
      await flush();
      expect(h.session.submit('9781492052203')).toBe(true);
      await vi.advanceTimersByTimeAsync(2000);
      expect(h.codes).toEqual(['9781492052203']);
    });
  });

  describe('release', () => {
    it('stops the camera and the decoder on success', async () => {
      const h = setup({ decoder: fakeDecoder([[ISBN]]) });
      h.session.start();
      await vi.advanceTimersByTimeAsync(500);
      expect(h.streams[0]?.tracks[0]?.stop).toHaveBeenCalled();
      expect(activeTrackCount()).toBe(0);
      expect(h.video.srcObject).toBeNull();
      await vi.advanceTimersByTimeAsync(0);
      expect(h.decoder.dispose).toHaveBeenCalled();
    });

    it('stops the camera and the decoder on dispose, and dispose can be repeated', async () => {
      const h = setup();
      h.session.start();
      await flush();
      expect(activeTrackCount()).toBe(1);
      h.session.dispose();
      h.session.dispose();
      await vi.advanceTimersByTimeAsync(0);
      expect(h.streams[0]?.tracks[0]?.stop).toHaveBeenCalledTimes(1);
      expect(activeTrackCount()).toBe(0);
      expect(h.decoder.dispose).toHaveBeenCalledTimes(1);
      // The frame loop is over.
      const frames = h.decoder.decode.mock.calls.length;
      await vi.advanceTimersByTimeAsync(1000);
      expect(h.decoder.decode.mock.calls.length).toBe(frames);
    });

    it('aborts decoder loading even if the decoder never settles', () => {
      let signal: AbortSignal | undefined;
      const h = setup({
        makeDecoder: (options) => {
          signal = options?.signal;
          return new Promise(() => undefined);
        },
      });
      h.session.start();
      expect(signal?.aborted).toBe(false);
      h.session.dispose();
      expect(signal?.aborted).toBe(true);
    });

    it('does nothing after dispose, also on page events', async () => {
      const h = setup();
      h.session.dispose();
      h.session.start();
      setVisibility('hidden');
      setVisibility('visible');
      window.dispatchEvent(new Event('pageshow'));
      await flush();
      expect(h.openCamera).not.toHaveBeenCalled();
    });
  });

  describe('a permission answer that comes late', () => {
    it('is ignored and its stream stopped when the session was closed meanwhile', async () => {
      let grant: (s: MediaStream) => void = () => undefined;
      const made = fakeStream();
      const h = setup({
        openCamera: () => new Promise<MediaStream>((resolve) => (grant = resolve)),
      });
      h.session.start();
      h.session.dispose();
      grant(made.stream);
      await flush();
      expect(made.tracks[0]?.stop).toHaveBeenCalled();
      expect(h.video.srcObject).toBeNull();
      expect(h.decoder.decode).not.toHaveBeenCalled();
      expect(h.codes).toEqual([]);
    });

    it('is ignored when the page was hidden meanwhile', async () => {
      const answers: ((s: MediaStream) => void)[] = [];
      const h = setup({
        openCamera: () => new Promise<MediaStream>((resolve) => answers.push(resolve)),
      });
      h.session.start();
      setVisibility('hidden');
      const late = fakeStream();
      answers[0]?.(late.stream);
      await flush();
      expect(late.tracks[0]?.stop).toHaveBeenCalled();
      expect(h.video.srcObject).toBeNull();
      expect(lastState(h)).toBe('paused');
      // Coming back asks again and uses the new answer only.
      setVisibility('visible');
      expect(answers).toHaveLength(2);
      const fresh = fakeStream();
      answers[1]?.(fresh.stream);
      await flush();
      expect(fresh.tracks[0]?.stop).not.toHaveBeenCalled();
      expect(h.video.srcObject).toBe(fresh.stream);
      h.session.dispose();
    });

    it('a denied answer after close does not report a problem', async () => {
      let deny: (e: unknown) => void = () => undefined;
      const h = setup({
        openCamera: () => new Promise<MediaStream>((_resolve, reject) => (deny = reject)),
      });
      h.session.start();
      h.session.dispose();
      deny(new DOMException('no', 'NotAllowedError'));
      await flush();
      expect(h.problems).toEqual([]);
    });
  });

  describe.each([
    ['visibilitychange', () => setVisibility('hidden'), () => setVisibility('visible')],
    [
      'pagehide / pageshow',
      () => window.dispatchEvent(new Event('pagehide')),
      () => window.dispatchEvent(new Event('pageshow')),
    ],
  ])('%s', (_name, hide, show) => {
    it('releases the camera when hidden and restarts it when shown', async () => {
      const h = setup();
      h.session.start();
      await flush();
      expect(activeTrackCount()).toBe(1);

      hide();
      expect(h.streams[0]?.tracks[0]?.stop).toHaveBeenCalled();
      expect(activeTrackCount()).toBe(0);
      expect(h.video.srcObject).toBeNull();
      expect(lastState(h)).toBe('paused');
      const frames = h.decoder.decode.mock.calls.length;
      await vi.advanceTimersByTimeAsync(1000);
      expect(h.decoder.decode.mock.calls.length).toBe(frames); // no frames while hidden

      show();
      await flush();
      expect(h.openCamera).toHaveBeenCalledTimes(2);
      expect(activeTrackCount()).toBe(1);
      expect(lastState(h)).toBe('scanning');
      expect(h.decoder.decode.mock.calls.length).toBeGreaterThan(frames);
      // The decoder was kept, not reloaded.
      expect(h.decoder.dispose).not.toHaveBeenCalled();
      h.session.dispose();
      expect(activeTrackCount()).toBe(0);
    });

    it('does not restart after a code was delivered', async () => {
      const h = setup({ decoder: fakeDecoder([[ISBN]]) });
      h.session.start();
      await vi.advanceTimersByTimeAsync(500);
      expect(h.codes).toEqual([ISBN]);
      hide();
      show();
      await flush();
      expect(h.openCamera).toHaveBeenCalledTimes(1);
    });

    it('does not restart after a problem', async () => {
      const h = setup({
        openCamera: vi.fn(() => Promise.reject(new DOMException('no', 'NotAllowedError'))),
      });
      h.session.start();
      await flush();
      hide();
      show();
      await flush();
      expect(h.problems).toEqual(['permission-denied']);
      expect(lastState(h)).toBe('problem');
    });
  });

  it('opened while the page is hidden, waits for it to be shown', async () => {
    setVisibility('hidden');
    const h = setup();
    h.session.start();
    expect(h.openCamera).not.toHaveBeenCalled();
    expect(lastState(h)).toBe('paused');
    setVisibility('visible');
    await flush();
    expect(h.openCamera).toHaveBeenCalledTimes(1);
    h.session.dispose();
  });

  describe('problems', () => {
    it.each([
      ['NotAllowedError', 'permission-denied'],
      ['NotFoundError', 'no-camera'],
      ['OverconstrainedError', 'no-camera'],
      ['AbortError', 'failed'],
    ])('%s is reported as %s', async (name, problem) => {
      const h = setup({
        openCamera: vi.fn(() => Promise.reject(new DOMException('x', name))),
      });
      h.session.start();
      await flush();
      expect(h.problems).toEqual([problem]);
      expect(lastState(h)).toBe('problem');
      h.session.dispose();
    });

    it('reports a decoder that cannot load and releases the camera', async () => {
      const h = setup({ makeDecoder: () => Promise.reject(new Error('wasm 404')) });
      h.session.start();
      await flush();
      expect(h.problems).toEqual(['decoder-failed']);
      expect(h.streams[0]?.tracks[0]?.stop).toHaveBeenCalled();
      h.session.dispose();
    });

    it('gives up after repeated capture failures', async () => {
      vi.stubGlobal(
        'createImageBitmap',
        vi.fn(() => Promise.reject(new Error('capture broke'))),
      );
      const h = setup();
      h.session.start();
      await vi.advanceTimersByTimeAsync(3000);
      expect(h.problems).toEqual(['capture-failed']);
      expect(h.streams[0]?.tracks[0]?.stop).toHaveBeenCalled();
      expect(h.decoder.decode).not.toHaveBeenCalled();
      h.session.dispose();
    });

    it('retry opens the camera again after a problem', async () => {
      const openCamera = vi
        .fn<() => Promise<MediaStream>>()
        .mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
      const fresh = fakeStream();
      openCamera.mockResolvedValue(fresh.stream);
      const h = setup({ openCamera });
      h.session.start();
      await flush();
      expect(lastState(h)).toBe('problem');
      h.session.retry();
      await flush();
      expect(openCamera).toHaveBeenCalledTimes(2);
      expect(lastState(h)).toBe('scanning');
      h.session.dispose();
    });
  });
});
