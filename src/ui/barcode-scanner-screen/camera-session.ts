// One camera session per open scanner dialog. It owns everything that has to be released:
// the camera stream, the decoder (a worker), the frame loop and the page lifecycle listeners.
//
//  - start() opens the camera and begins reading frames; calling it while running does nothing.
//  - stop (internal) releases the camera only. It is not terminal: the page being hidden stops
//    the camera and showing it again restarts it, with the decoder kept loaded.
//  - dispose() releases everything for good. It is safe to call more than once.
//  - Every asynchronous step checks that its run is still the current one, so a permission answer
//    that arrives after a stop, a close or an unmount is ignored and its stream is stopped.
//  - A code is delivered at most once, from the camera or from the manual field.
import {
  classifyCameraError,
  openRearCamera,
  setTorch,
  supportsTorch,
  type CameraProblem,
} from './camera';
import { createDecoder } from './create-decoder';
import { releaseFrame, type BarcodeDecoder } from './decoder';
import {
  CENTRAL_REGION,
  FrameGrabber,
  waitForFirstFrame,
  type CaptureRegion,
} from './frame-capture';
import { acceptScannedCode } from './isbn';
import { registerStream, stopStream } from './track-registry';

export const FRAME_INTERVAL_MS = 125; // at most ~8 frames per second
// Stop with an error instead of retrying forever when capture or decoding keeps failing.
const MAX_CONSECUTIVE_FAILURES = 10;

export type ScannerProblem = CameraProblem | 'decoder-failed' | 'capture-failed';

/**
 * starting: waiting for the camera or its first frame. scanning: reading frames.
 * paused: the page is hidden, the camera is released and comes back with the page.
 * problem: the camera or the decoder cannot be used (see `onProblem`). done: disposed.
 */
export type SessionState = 'starting' | 'scanning' | 'paused' | 'problem' | 'done';

export interface SessionOptions {
  /** The preview element, read when the camera starts (it may not exist before that). */
  getVideo: () => HTMLVideoElement | null;
  /** Called at most once, with the ISBN-13. The session has released everything before. */
  onCode: (isbn: string, info: { elapsedMs: number | null }) => void;
  onState?: (state: SessionState) => void;
  onProblem?: (problem: ScannerProblem) => void;
  onTorchAvailable?: (available: boolean) => void;
  onDecoderKind?: (kind: BarcodeDecoder['kind']) => void;
  /** Use zxing-wasm even if the browser has BarcodeDetector. */
  forceFallback?: boolean;
  /** The part of each frame that is decoded (default: the central 80 %). */
  region?: CaptureRegion;
  // Test seams.
  openCamera?: () => Promise<MediaStream>;
  makeDecoder?: typeof createDecoder;
}

export class CameraSession {
  private readonly opts: SessionOptions;
  private readonly lifecycle = new AbortController();
  private decoderPromise: Promise<BarcodeDecoder> | null = null;
  // Incremented by every start and stop; an async step belongs to the run it began in.
  private run = 0;
  private running = false;
  private suspended = false; // stopped by the page being hidden, to restart on return
  private disposed = false;
  private stream: MediaStream | null = null;
  private track: MediaStreamTrack | null = null;
  private frameAbort: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;

  constructor(options: SessionOptions) {
    this.opts = options;
    document.addEventListener('visibilitychange', this.onVisibility);
    window.addEventListener('pagehide', this.onPageHide);
    window.addEventListener('pageshow', this.onPageShow);
  }

  get isDisposed(): boolean {
    return this.disposed;
  }

  /** Opens the camera. Does nothing while it is already running, after dispose, or when hidden. */
  start(): void {
    if (this.disposed || this.running) return;
    if (document.visibilityState === 'hidden') {
      this.suspended = true;
      this.opts.onState?.('paused');
      return;
    }
    this.suspended = false;
    this.running = true;
    const run = ++this.run;
    this.opts.onState?.('starting');
    void this.begin(run);
  }

  /** Try again after a problem (the user may have changed the permission). */
  retry(): void {
    if (this.disposed) return;
    this.releaseCamera();
    this.start();
  }

  /** Delivers a code typed by the user, once, like a scanned one. */
  submit(isbn: string): boolean {
    return this.deliver(isbn, null);
  }

  async toggleTorch(on: boolean): Promise<boolean> {
    const track = this.track;
    if (!track) return false;
    try {
      await setTorch(track, on);
      return true;
    } catch {
      this.opts.onTorchAvailable?.(false);
      return false;
    }
  }

  /** Releases the camera, the decoder and the listeners for good. */
  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    document.removeEventListener('visibilitychange', this.onVisibility);
    window.removeEventListener('pagehide', this.onPageHide);
    window.removeEventListener('pageshow', this.onPageShow);
    this.releaseCamera();
    // Terminates the worker even if it is still loading (or never answers).
    this.lifecycle.abort();
    this.releaseDecoder();
    this.opts.onState?.('done');
  }

  // --- page lifecycle -------------------------------------------------------------------------

  private readonly onVisibility = () => {
    if (document.visibilityState === 'hidden') this.suspend();
    else this.resume();
  };
  private readonly onPageHide = () => this.suspend();
  private readonly onPageShow = () => {
    if (document.visibilityState !== 'hidden') this.resume();
  };

  private suspend(): void {
    if (this.disposed || !this.running) return;
    this.releaseCamera();
    this.suspended = true;
    this.opts.onState?.('paused');
  }

  private resume(): void {
    if (this.disposed || !this.suspended) return;
    this.start();
  }

  // --- the run --------------------------------------------------------------------------------

  private current(run: number): boolean {
    return !this.disposed && this.run === run;
  }

  /** Stops the camera and the frame loop. The decoder stays loaded. */
  private releaseCamera(): void {
    this.run++; // whatever is still pending belongs to a run that no longer counts
    this.running = false;
    this.suspended = false;
    clearTimeout(this.timer);
    this.frameAbort?.abort();
    this.frameAbort = null;
    if (this.stream) stopStream(this.stream);
    this.stream = null;
    this.track = null;
    const video = this.opts.getVideo();
    if (video) video.srcObject = null;
    this.opts.onTorchAvailable?.(false);
  }

  private releaseDecoder(): void {
    const decoder = this.decoderPromise;
    this.decoderPromise = null;
    void decoder?.then(
      (d) => d.dispose(),
      () => undefined,
    );
  }

  private fail(run: number, problem: ScannerProblem): void {
    if (!this.current(run)) return;
    this.releaseCamera();
    // Nothing is read until the user tries again, which loads a decoder again.
    this.releaseDecoder();
    this.opts.onState?.('problem');
    this.opts.onProblem?.(problem);
  }

  private deliver(isbn: string, elapsedMs: number | null): boolean {
    if (this.disposed) return false;
    this.dispose();
    this.opts.onCode(isbn, { elapsedMs });
    return true;
  }

  private getDecoder(): Promise<BarcodeDecoder> {
    if (!this.decoderPromise) {
      // Loaded in parallel with the camera: the wasm download overlaps the permission prompt.
      const make = this.opts.makeDecoder ?? createDecoder;
      this.decoderPromise = make({
        forceFallback: this.opts.forceFallback ?? false,
        signal: this.lifecycle.signal,
      });
      this.decoderPromise.catch(() => undefined);
    }
    return this.decoderPromise;
  }

  private async begin(run: number): Promise<void> {
    const decoderPromise = this.getDecoder();
    let stream: MediaStream;
    try {
      stream = await (this.opts.openCamera ?? openRearCamera)();
    } catch (e) {
      this.fail(run, classifyCameraError(e));
      return;
    }
    if (!this.current(run)) {
      // The answer came after a close, a hide or a restart: nobody wants this stream.
      stopStream(stream);
      return;
    }
    registerStream(stream);
    this.stream = stream;
    const track = stream.getVideoTracks()[0] ?? null;
    this.track = track;
    if (track && supportsTorch(track)) this.opts.onTorchAvailable?.(true);

    const video = this.opts.getVideo();
    if (!video) return this.fail(run, 'failed');
    video.srcObject = stream;
    try {
      await video.play();
    } catch {
      return this.fail(run, 'failed');
    }
    if (!this.current(run)) return;
    let decoder: BarcodeDecoder;
    try {
      decoder = await decoderPromise;
    } catch {
      return this.fail(run, 'decoder-failed');
    }
    if (!this.current(run)) return;
    this.opts.onDecoderKind?.(decoder.kind);

    const grabber = FrameGrabber.create({ acceptsBitmaps: decoder.acceptsBitmaps });
    if (!grabber) return this.fail(run, 'capture-failed');

    const frameAbort = new AbortController();
    this.frameAbort = frameAbort;
    // Scan timer: from the first frame of the camera preview to the accepted result.
    if (!(await waitForFirstFrame(video, frameAbort.signal))) return;
    if (!this.current(run)) return;
    this.opts.onState?.('scanning');
    void this.loop(run, video, decoder, grabber);
  }

  private async loop(
    run: number,
    video: HTMLVideoElement,
    decoder: BarcodeDecoder,
    grabber: FrameGrabber,
  ): Promise<void> {
    const startedAt = performance.now();
    const region = this.opts.region ?? CENTRAL_REGION;
    let failures = 0;
    const tick = async () => {
      if (!this.current(run)) return;
      const tickStart = performance.now();
      let isbn: string | null = null;
      try {
        if (video.videoWidth > 0) {
          const frame = await grabber.grab(video, region);
          if (!this.current(run)) {
            releaseFrame(frame);
            return;
          }
          const codes = await decoder.decode(frame);
          isbn = codes.map(acceptScannedCode).find((c) => c !== null) ?? null;
          failures = 0;
        }
      } catch {
        // A single bad frame is not fatal, but not being able to read frames at all is.
        if (this.current(run) && ++failures >= MAX_CONSECUTIVE_FAILURES) {
          return this.fail(run, 'capture-failed');
        }
      }
      if (!this.current(run)) return;
      if (isbn !== null) {
        this.deliver(isbn, Math.round(performance.now() - startedAt));
        return;
      }
      const wait = Math.max(0, FRAME_INTERVAL_MS - (performance.now() - tickStart));
      this.timer = setTimeout(() => void tick(), wait);
    };
    await tick();
  }
}
