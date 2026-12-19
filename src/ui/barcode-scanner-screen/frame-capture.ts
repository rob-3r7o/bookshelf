// Getting camera frames to the decoder. Browsers differ: createImageBitmap(video, options) is
// missing or throws in some, and older iOS (< 16.4) has no OffscreenCanvas in workers, so those
// need plain pixels (ImageData) read through a main-thread canvas.
import type { Frame } from './decoder';

export const MAX_FRAME_WIDTH = 1280;

export type CaptureMethod = 'bitmap-resized' | 'bitmap' | 'canvas';

/**
 * Resolves true once the video has shown a frame, also if playback started before we asked.
 * Aborting the signal removes the listener or callback and resolves false.
 */
export function waitForFirstFrame(video: HTMLVideoElement, signal?: AbortSignal): Promise<boolean> {
  // Not in every browser's types or implementation yet.
  const withCallback = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (callback: () => void) => number;
    cancelVideoFrameCallback?: (handle: number) => void;
  };
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve(false);
    let cleanup = () => {};
    const done = (shown: boolean) => {
      cleanup();
      signal?.removeEventListener('abort', onAbort);
      resolve(shown);
    };
    const onAbort = () => done(false);
    signal?.addEventListener('abort', onAbort, { once: true });

    if (withCallback.requestVideoFrameCallback) {
      const handle = withCallback.requestVideoFrameCallback(() => done(true));
      cleanup = () => withCallback.cancelVideoFrameCallback?.(handle);
    } else if (video.readyState >= 2 && !video.paused) {
      // HAVE_CURRENT_DATA and playing: 'playing' already fired and will not fire again.
      done(true);
    } else {
      const onPlaying = () => done(true);
      video.addEventListener('playing', onPlaying, { once: true });
      cleanup = () => video.removeEventListener('playing', onPlaying);
    }
  });
}

/** A part of the video frame, as fractions (0..1) of its width and height. */
export interface CaptureRegion {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** The central 80 % of the frame in both directions (Dart: flutter_zxing `cropPercent: 0.8`). */
export const CENTRAL_REGION: CaptureRegion = { x: 0.1, y: 0.1, width: 0.8, height: 0.8 };

interface PixelRect {
  sx: number;
  sy: number;
  sw: number;
  sh: number;
}

function sourceRect(video: HTMLVideoElement, region: CaptureRegion): PixelRect {
  const sx = Math.min(video.videoWidth - 1, Math.max(0, Math.round(region.x * video.videoWidth)));
  const sy = Math.min(video.videoHeight - 1, Math.max(0, Math.round(region.y * video.videoHeight)));
  return {
    sx,
    sy,
    sw: Math.max(1, Math.min(video.videoWidth - sx, Math.round(region.width * video.videoWidth))),
    sh: Math.max(
      1,
      Math.min(video.videoHeight - sy, Math.round(region.height * video.videoHeight)),
    ),
  };
}

function scaledSize(width: number, height: number): { width: number; height: number } {
  const scale = Math.min(1, MAX_FRAME_WIDTH / width);
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function createCanvas(): { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null {
  try {
    if (typeof document === 'undefined') return null;
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    return ctx ? { canvas, ctx } : null;
  } catch {
    return null;
  }
}

export class FrameGrabber {
  private readonly methods: CaptureMethod[];
  private readonly canvas: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null;

  private constructor(
    methods: CaptureMethod[],
    canvas: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D } | null,
  ) {
    this.methods = methods;
    this.canvas = canvas;
  }

  /**
   * Null when this browser has no way to capture frames at all.
   * `acceptsBitmaps` is false when the decoder needs ImageData.
   */
  static create(options: { acceptsBitmaps: boolean }): FrameGrabber | null {
    const methods: CaptureMethod[] = [];
    if (options.acceptsBitmaps && typeof createImageBitmap === 'function') {
      methods.push('bitmap-resized', 'bitmap');
    }
    const canvas = createCanvas();
    if (canvas) methods.push('canvas');
    return methods.length > 0 ? new FrameGrabber(methods, canvas) : null;
  }

  /** The method used for the next frame (the first one that has not failed). */
  get method(): CaptureMethod {
    return this.methods[0] as CaptureMethod;
  }

  /**
   * Captures the current video frame. A method that throws is dropped in favour of the next one;
   * the last method stays and its error is rethrown so the caller can count failures.
   * With a `region`, only that part of the frame is captured (and decoded).
   */
  async grab(video: HTMLVideoElement, region?: CaptureRegion): Promise<Frame> {
    if (video.videoWidth === 0) throw new Error('The video has no frame yet');
    for (;;) {
      try {
        return await this.grabWith(this.method, video, region);
      } catch (e) {
        if (this.methods.length === 1) throw e;
        this.methods.shift();
      }
    }
  }

  private grabWith(
    method: CaptureMethod,
    video: HTMLVideoElement,
    region: CaptureRegion | undefined,
  ): Promise<Frame> {
    const rect = region ? sourceRect(video, region) : null;
    const { width, height } = scaledSize(
      rect?.sw ?? video.videoWidth,
      rect?.sh ?? video.videoHeight,
    );
    switch (method) {
      case 'bitmap-resized': {
        const options = { resizeWidth: width, resizeHeight: height };
        return rect
          ? createImageBitmap(video, rect.sx, rect.sy, rect.sw, rect.sh, options)
          : createImageBitmap(video, options);
      }
      case 'bitmap':
        return rect
          ? createImageBitmap(video, rect.sx, rect.sy, rect.sw, rect.sh)
          : createImageBitmap(video);
      case 'canvas': {
        const { canvas, ctx } = this.canvas as NonNullable<FrameGrabber['canvas']>;
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        if (rect) ctx.drawImage(video, rect.sx, rect.sy, rect.sw, rect.sh, 0, 0, width, height);
        else ctx.drawImage(video, 0, 0, width, height);
        return Promise.resolve(ctx.getImageData(0, 0, width, height));
      }
    }
  }
}
