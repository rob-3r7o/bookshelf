export type WorkerRequest =
  | { type: 'init'; hideOffscreen: boolean }
  | { type: 'decode'; id: number; frame: ImageBitmap | ImageData };

export type WorkerResponse =
  /** `acceptsBitmaps`: the worker can turn an ImageBitmap into pixels (OffscreenCanvas + 2d). */
  | { type: 'ready'; acceptsBitmaps: boolean }
  | { type: 'init-failed'; message: string }
  | { type: 'result'; id: number; codes: string[] }
  | { type: 'error'; id: number; message: string };
