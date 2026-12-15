import { afterEach, describe, expect, it, vi } from 'vitest';
import { FrameGrabber, waitForFirstFrame } from '../../src/ui/barcode-scanner-screen/frame-capture';

function video(
  props: Partial<Record<'readyState' | 'paused' | 'videoWidth' | 'videoHeight', unknown>> = {},
) {
  return {
    readyState: 0,
    paused: true,
    videoWidth: 1920,
    videoHeight: 1080,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    ...props,
  } as unknown as HTMLVideoElement & { addEventListener: ReturnType<typeof vi.fn> };
}

function stubCanvas(available: boolean) {
  const imageData = { width: 1280, height: 720, data: new Uint8ClampedArray(4) };
  const ctx = { drawImage: vi.fn(), getImageData: vi.fn(() => imageData) };
  const canvas = { width: 0, height: 0, getContext: vi.fn(() => (available ? ctx : null)) };
  vi.stubGlobal('document', { createElement: vi.fn(() => canvas) });
  return { ctx, canvas, imageData };
}

afterEach(() => vi.unstubAllGlobals());

describe('waitForFirstFrame', () => {
  it('uses requestVideoFrameCallback when present', async () => {
    const v = video();
    (
      v as unknown as { requestVideoFrameCallback: (cb: () => void) => void }
    ).requestVideoFrameCallback = (cb) => cb();
    await waitForFirstFrame(v);
    expect(v.addEventListener).not.toHaveBeenCalled();
  });

  it('resolves at once when the video is already playing (the "playing" event has fired)', async () => {
    const v = video({ readyState: 4, paused: false });
    await waitForFirstFrame(v);
    expect(v.addEventListener).not.toHaveBeenCalled();
  });

  it('waits for "playing" when there is no frame yet', async () => {
    const v = video({ readyState: 1, paused: false });
    let resolved = false;
    const done = waitForFirstFrame(v).then(() => (resolved = true));
    await Promise.resolve();
    expect(resolved).toBe(false);
    const [type, listener] = v.addEventListener.mock.calls[0] as [string, () => void];
    expect(type).toBe('playing');
    listener();
    await done;
    expect(resolved).toBe(true);
  });
});

describe('waitForFirstFrame cancellation', () => {
  it('removes the "playing" listener when aborted before the event', async () => {
    const v = video({ readyState: 1, paused: false });
    const remove = vi.fn();
    (v as unknown as { removeEventListener: unknown }).removeEventListener = remove;
    const controller = new AbortController();
    const pending = waitForFirstFrame(v, controller.signal);
    const [, listener] = v.addEventListener.mock.calls[0] as [string, () => void];
    controller.abort();
    expect(await pending).toBe(false);
    expect(remove).toHaveBeenCalledWith('playing', listener);
  });

  it('cancels the video frame callback when aborted', async () => {
    const v = video();
    const cancel = vi.fn();
    Object.assign(v, { requestVideoFrameCallback: () => 7, cancelVideoFrameCallback: cancel });
    const controller = new AbortController();
    const pending = waitForFirstFrame(v, controller.signal);
    controller.abort();
    expect(await pending).toBe(false);
    expect(cancel).toHaveBeenCalledWith(7);
  });

  it('registers nothing when already aborted', async () => {
    const v = video({ readyState: 1 });
    const controller = new AbortController();
    controller.abort();
    expect(await waitForFirstFrame(v, controller.signal)).toBe(false);
    expect(v.addEventListener).not.toHaveBeenCalled();
  });

  it('resolves true and leaves nothing behind when the frame arrives first', async () => {
    const v = video({ readyState: 1 });
    const remove = vi.fn();
    (v as unknown as { removeEventListener: unknown }).removeEventListener = remove;
    const controller = new AbortController();
    const pending = waitForFirstFrame(v, controller.signal);
    (v.addEventListener.mock.calls[0] as [string, () => void])[1]();
    expect(await pending).toBe(true);
    expect(remove).toHaveBeenCalled();
  });
});

describe('FrameGrabber', () => {
  it('is unavailable without createImageBitmap and without a canvas', () => {
    vi.stubGlobal('createImageBitmap', undefined);
    stubCanvas(false);
    expect(FrameGrabber.create({ acceptsBitmaps: true })).toBeNull();
  });

  it('prefers a resized bitmap', async () => {
    const bitmap = { close: vi.fn() };
    const create = vi.fn(() => Promise.resolve(bitmap));
    vi.stubGlobal('createImageBitmap', create);
    stubCanvas(true);
    const grabber = FrameGrabber.create({ acceptsBitmaps: true });
    expect(await grabber?.grab(video())).toBe(bitmap);
    expect(create).toHaveBeenCalledWith(expect.anything(), {
      resizeWidth: 1280,
      resizeHeight: 720,
    });
  });

  it('retries without resize options when they throw', async () => {
    const bitmap = { close: vi.fn() };
    const create = vi.fn((_v: unknown, options?: unknown) =>
      options ? Promise.reject(new TypeError('options unsupported')) : Promise.resolve(bitmap),
    );
    vi.stubGlobal('createImageBitmap', create);
    stubCanvas(true);
    const grabber = FrameGrabber.create({ acceptsBitmaps: true });
    expect(await grabber?.grab(video())).toBe(bitmap);
    expect(grabber?.method).toBe('bitmap');
  });

  it('falls back to a canvas and ImageData when bitmaps fail', async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('no bitmaps')));
    const { ctx, canvas, imageData } = stubCanvas(true);
    const grabber = FrameGrabber.create({ acceptsBitmaps: true });
    expect(await grabber?.grab(video())).toBe(imageData);
    expect(grabber?.method).toBe('canvas');
    expect(canvas.width).toBe(1280);
    expect(ctx.drawImage).toHaveBeenCalledWith(expect.anything(), 0, 0, 1280, 720);
  });

  it('uses only the canvas when the decoder cannot take bitmaps (iOS < 16.4 worker)', async () => {
    const create = vi.fn();
    vi.stubGlobal('createImageBitmap', create);
    const { imageData } = stubCanvas(true);
    const grabber = FrameGrabber.create({ acceptsBitmaps: false });
    expect(await grabber?.grab(video())).toBe(imageData);
    expect(create).not.toHaveBeenCalled();
  });

  it("rethrows the last method's error instead of giving up for good", async () => {
    vi.stubGlobal('createImageBitmap', () => Promise.reject(new Error('still failing')));
    stubCanvas(false);
    const grabber = FrameGrabber.create({ acceptsBitmaps: true });
    await expect(grabber?.grab(video())).rejects.toThrow('still failing');
    await expect(grabber?.grab(video())).rejects.toThrow('still failing');
  });

  it('refuses a video without a frame', async () => {
    stubCanvas(true);
    const grabber = FrameGrabber.create({ acceptsBitmaps: false });
    await expect(grabber?.grab(video({ videoWidth: 0 }))).rejects.toThrow();
  });
});
