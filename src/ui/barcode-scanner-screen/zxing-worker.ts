/// <reference lib="webworker" />
import { devToolsEnabled } from '../../core/helpers/dev-tools';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { configureZxing, readEan13 } from './zxing-core';
import type { WorkerRequest, WorkerResponse } from './zxing-messages';

const ready = configureZxing({
  locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
});

// Set from the init message, in dev builds only (see ZxingWorkerDecoder).
let hideOffscreen = false;

/** True when this worker can turn an ImageBitmap into pixels. */
function canConvertBitmaps(): boolean {
  if (hideOffscreen || typeof OffscreenCanvas === 'undefined') return false;
  try {
    return new OffscreenCanvas(1, 1).getContext('2d') !== null;
  } catch {
    return false;
  }
}

function toImageData(frame: ImageBitmap | ImageData): ImageData {
  if (!('close' in frame)) return frame;
  try {
    if (!canConvertBitmaps()) {
      throw new Error('OffscreenCanvas is not available in this worker; send ImageData instead');
    }
    const canvas = new OffscreenCanvas(frame.width, frame.height);
    const ctx = canvas.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('2D canvas is not available in the worker');
    ctx.drawImage(frame, 0, 0);
    return ctx.getImageData(0, 0, canvas.width, canvas.height);
  } finally {
    frame.close();
  }
}

function reply(message: WorkerResponse): void {
  postMessage(message);
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.type === 'init') {
    hideOffscreen = devToolsEnabled && request.hideOffscreen;
    ready.then(
      () => reply({ type: 'ready', acceptsBitmaps: canConvertBitmaps() }),
      (e: unknown) => reply({ type: 'init-failed', message: String(e) }),
    );
    return;
  }
  const { id, frame } = request;
  ready
    .then(() => readEan13(toImageData(frame)))
    .then(
      (codes) => reply({ type: 'result', id, codes }),
      (e: unknown) => reply({ type: 'error', id, message: String(e) }),
    );
};
