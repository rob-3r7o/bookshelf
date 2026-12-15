/// <reference lib="webworker" />
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';
import { configureZxing, readEan13 } from './zxing-core';
import type { WorkerRequest, WorkerResponse } from './zxing-messages';

const ready = configureZxing({
  locateFile: (path, prefix) => (path.endsWith('.wasm') ? wasmUrl : prefix + path),
});

function toImageData(frame: ImageBitmap | ImageData): ImageData {
  if (frame instanceof ImageData) return frame;
  const canvas = new OffscreenCanvas(frame.width, frame.height);
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  if (!ctx) throw new Error('2D canvas is not available in the worker');
  ctx.drawImage(frame, 0, 0);
  frame.close();
  return ctx.getImageData(0, 0, canvas.width, canvas.height);
}

function reply(message: WorkerResponse): void {
  postMessage(message);
}

self.onmessage = (event: MessageEvent<WorkerRequest>) => {
  const request = event.data;
  if (request.type === 'init') {
    ready.then(
      () => reply({ type: 'ready' }),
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
