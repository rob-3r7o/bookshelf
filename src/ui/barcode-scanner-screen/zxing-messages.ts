export type WorkerRequest =
  | { type: 'init' }
  | { type: 'decode'; id: number; frame: ImageBitmap | ImageData };

export type WorkerResponse =
  | { type: 'ready' }
  | { type: 'init-failed'; message: string }
  | { type: 'result'; id: number; codes: string[] }
  | { type: 'error'; id: number; message: string };
