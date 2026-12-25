// The engine of Discover as the store sees it: in a worker that answers one request after the
// other, or directly where there are no workers (Node tests).
import type { DiscoverEngine } from './contract';
import { answer, type EngineRequest, type EngineResponse } from './discover-messages';
import type { LocalEngine } from './engine';

const defaultWorker = () =>
  new Worker(new URL('./discover-worker.ts', import.meta.url), { type: 'module' });

export interface EngineOptions {
  /** Called once when the worker could not be started or has crashed: this engine is of no use then. */
  onCrash?: (error: Error) => void;
  createWorker?: () => Worker;
}

type Send = (request: EngineRequest, moved: ArrayBuffer[]) => void;

export function createDiscoverEngine({
  onCrash,
  createWorker = 'Worker' in globalThis ? defaultWorker : undefined,
}: EngineOptions = {}): DiscoverEngine {
  const waiting = new Map<
    number,
    { resolve: (result: unknown) => void; reject: (error: Error) => void }
  >();
  let calls = 0;
  /** Why nothing more can be asked. */
  let ended: Error | null = null;

  const end = (error: Error) => {
    if (ended !== null) return false;
    ended = error;
    for (const { reject } of waiting.values()) reject(error);
    waiting.clear();
    return true;
  };
  const receive = (response: EngineResponse) => {
    const asked = waiting.get(response.call);
    waiting.delete(response.call);
    if (response.ok) asked?.resolve(response.result);
    else asked?.reject(new Error(response.message));
  };

  let send: Send;
  let terminate = () => {};
  if (createWorker === undefined) {
    // Loaded apart: a page with workers has no use for the engine itself.
    let engine: Promise<LocalEngine> | null = null;
    send = (request) => {
      engine ??= import('./engine').then(({ createEngine }) => createEngine());
      void engine.then((local) => receive(answer(local, request)));
    };
  } else {
    const crash = (message: string) => {
      const error = new Error(`The engine of Discover stopped: ${message}`);
      if (!end(error)) return;
      terminate();
      onCrash?.(error);
    };
    let worker: Worker | null = null;
    try {
      worker = createWorker();
      const started = worker;
      terminate = () => started.terminate();
      worker.onmessage = ({ data }: MessageEvent<EngineResponse>) => receive(data);
      worker.onerror = (e) => crash(e.message || 'the worker could not be loaded');
      worker.onmessageerror = () => crash('an answer could not be read');
    } catch (e) {
      // Not before the caller has the engine in its hands.
      const message = e instanceof Error ? e.message : String(e);
      queueMicrotask(() => crash(message));
    }
    send = (request, moved) => worker?.postMessage(request, moved);
  }

  const ask = <Method extends EngineRequest['method']>(
    method: Method,
    args: Parameters<LocalEngine[Method]>,
    moved: ArrayBuffer[] = [],
  ) =>
    new Promise<ReturnType<LocalEngine[Method]>>((resolve, reject) => {
      if (ended !== null) {
        reject(ended);
        return;
      }
      const call = ++calls;
      waiting.set(call, { resolve: resolve as (result: unknown) => void, reject });
      try {
        send({ call, method, args } as EngineRequest, moved);
      } catch (e) {
        waiting.delete(call);
        reject(e instanceof Error ? e : new Error(String(e)));
      }
    });

  return {
    load: (file, bytes) => ask('load', [file, bytes], [bytes]),
    forgetCharts: () => ask('forgetCharts', []),
    setReader: (reader) => ask('setReader', [reader]),
    dates: () => ask('dates', []),
    feed: (filters, perShelf) => ask('feed', [filters, perShelf]),
    shelf: (id, filters, limit) => ask('shelf', [id, filters, limit]),
    book: (key) => ask('book', [key]),
    basis: () => ask('basis', []),
    close() {
      if (end(new Error('The engine of Discover was closed'))) terminate();
    },
  };
}
