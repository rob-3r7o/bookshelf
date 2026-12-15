// Getting camera frames to the decoder. Browsers differ: createImageBitmap(video, options) is
// missing or throws in some, and older iOS (< 16.4) has no OffscreenCanvas in workers, so those
// need plain pixels (ImageData) read through a main-thread canvas.
import type { Frame } from './decoder';

export const MAX_FRAME_WIDTH = 1280;

export type CaptureMethod = 'bitmap-resized' | 'bitmap' | 'canvas';

/** Resolves once the video has shown a frame, also if playback started before we asked. */
export function waitForFirstFrame(video: HTMLVideoElement): Promise<void> {
  // Not in every browser's types or implementation yet.
  const withCallback = video as HTMLVideoElement & {
    requestVideoFrameCallback?: (callback: () => void) => number;
  };
  return new Promise((resolve) => {
    if (withCallback.requestVideoFrameCallback) {
      withCallback.requestVideoFrameCallback(() => resolve());
    } else if (video.readyState >= 2 && !video.paused) {
      // HAVE_CURRENT_DATA and playing: 'playing' already fired and will not fire again.
      resolve();
    } else {
      video.addEventListener('playing', () => resolve(), { once: true });
    }
  });
}

function scaledSize(video: HTMLVideoElement): { width: number; height: number } {
  const scale = Math.min(1, MAX_FRAME_WIDTH / video.videoWidth);
  return {
    width: Math.max(1, Math.round(video.videoWidth * scale)),
    height: Math.max(1, Math.round(video.videoHeight * scale)),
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
   */
  async grab(video: HTMLVideoElement): Promise<Frame> {
    if (video.videoWidth === 0) throw new Error('The video has no frame yet');
    for (;;) {
      try {
        return await this.grabWith(this.method, video);
      } catch (e) {
        if (this.methods.length === 1) throw e;
        this.methods.shift();
      }
    }
  }

  private grabWith(method: CaptureMethod, video: HTMLVideoElement): Promise<Frame> {
    const { width, height } = scaledSize(video);
    switch (method) {
      case 'bitmap-resized':
        return createImageBitmap(video, { resizeWidth: width, resizeHeight: height });
      case 'bitmap':
        return createImageBitmap(video);
      case 'canvas': {
        const { canvas, ctx } = this.canvas as NonNullable<FrameGrabber['canvas']>;
        if (canvas.width !== width) canvas.width = width;
        if (canvas.height !== height) canvas.height = height;
        ctx.drawImage(video, 0, 0, width, height);
        return Promise.resolve(ctx.getImageData(0, 0, width, height));
      }
    }
  }
}
