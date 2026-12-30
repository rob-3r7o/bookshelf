// The search page's side of ./names-worker.ts. Whatever goes wrong there, there are no suggestions.
import type { Correction, NameScope, Suggestion } from './names-index';
import type { NamesRequest, NamesResponse, NamesStart } from './names-messages';

export interface Names {
  suggest(text: string, scope: NameScope, most: number): Promise<Suggestion[]>;
  correct(text: string, scope: NameScope): Promise<Correction | null>;
  close(): void;
}

const defaultWorker = () =>
  new Worker(new URL('./names-worker.ts', import.meta.url), { type: 'module' });

export function createNames(
  start: NamesStart,
  createWorker: (() => Worker) | undefined = 'Worker' in globalThis ? defaultWorker : undefined,
): Names {
  const waiting = new Map<number, (result: NamesResponse['result']) => void>();
  let calls = 0;
  let worker: Worker | null = null;
  const end = () => {
    worker?.terminate();
    worker = null;
    for (const answer of waiting.values()) answer(null);
    waiting.clear();
  };
  try {
    worker = createWorker?.() ?? null;
    if (worker) {
      worker.onmessage = ({ data }: MessageEvent<NamesResponse>) => {
        waiting.get(data.call)?.(data.result);
        waiting.delete(data.call);
      };
      worker.onerror = end;
      worker.onmessageerror = end;
      worker.postMessage(start);
    }
  } catch {
    end();
  }
  const ask = (request: NamesRequest) =>
    new Promise<NamesResponse['result']>((resolve) => {
      if (worker === null) return resolve(null);
      waiting.set(request.call, resolve);
      worker.postMessage(request);
    });
  return {
    suggest: async (text, scope, most) =>
      ((await ask({ call: ++calls, method: 'suggest', text, scope, most })) as
        Suggestion[] | null) ?? [],
    correct: async (text, scope) =>
      (await ask({ call: ++calls, method: 'correct', text, scope })) as Correction | null,
    close: end,
  };
}
