// The engine as the store sees it: the calls to the worker, their answers, and its failures.
import { describe, expect, it, vi } from 'vitest';
import {
  answer,
  type EngineRequest,
  type EngineResponse,
} from '../../../src/logic/discover/discover-messages';
import { createEngine } from '../../../src/logic/discover/engine';
import { createDiscoverEngine } from '../../../src/logic/discover/engine-client';
import { DATA_DAY, testCatalogue } from '../../helpers/discover-data';
import { ALL, bytesOf, ownWork, readerWith, titles } from '../../helpers/discover-reader';

/** A worker with the real engine; `isSlow` keeps its answers back until `answerAll`. */
class FakeWorker {
  onmessage: ((e: MessageEvent<EngineResponse>) => void) | null = null;
  onerror: ((e: ErrorEvent) => void) | null = null;
  onmessageerror: (() => void) | null = null;
  terminate = vi.fn();
  readonly moved: Transferable[][] = [];
  readonly calls: EngineRequest['method'][] = [];
  isSlow = false;
  private readonly engine = createEngine();
  private readonly held: EngineResponse[] = [];

  postMessage(request: EngineRequest, moved: Transferable[]) {
    this.moved.push(moved);
    this.calls.push(request.method);
    // What crosses to a worker is a copy, and a function in it is an error.
    const response = structuredClone(answer(this.engine, structuredClone(request)));
    if (this.isSlow) this.held.push(response);
    else queueMicrotask(() => this.reply(response));
  }
  reply(data: EngineResponse) {
    this.onmessage?.({ data } as MessageEvent<EngineResponse>);
  }
  /** The last question first: the answers are told apart by their number. */
  answerAll() {
    for (const response of this.held.splice(0).reverse()) this.reply(response);
  }
}
const started = (onCrash?: (error: Error) => void) => {
  const worker = new FakeWorker();
  const engine = createDiscoverEngine({
    createWorker: () => worker as unknown as Worker,
    ...(onCrash ? { onCrash } : {}),
  });
  return { worker, engine };
};
const catalogue = () => bytesOf(testCatalogue()).buffer;

describe('the client of the engine', () => {
  it('asks the worker and moves the files there instead of copying them', async () => {
    const { worker, engine } = started();
    const bytes = catalogue();
    expect(await engine.load({ kind: 'catalogue' }, bytes)).toBe(true);
    expect(worker.moved[0]).toEqual([bytes]);
    expect(await engine.load({ kind: 'trending' }, bytesOf('no').buffer)).toBe(false);
    await engine.setReader(readerWith([ownWork(1, { rating: 50 })]));
    expect(await engine.dates()).toEqual({ catalogue: DATA_DAY, charts: null, trending: null });
    expect(titles((await engine.shelf('series', ALL, 5)).books)).toEqual(['The Glass Harbour']);
    expect((await engine.feed(ALL, 5)).shelves[0]!.id).toBe('foryou');
    expect((await engine.book('OL4W'))!.book.title).toBe('Thornwood');
    expect(await engine.book('OL404W')).toBeNull();
    expect((await engine.basis()).known).toBe(1);
    await engine.forgetCharts();
    expect(worker.calls).toEqual([
      'load',
      'load',
      'setReader',
      'dates',
      'shelf',
      'feed',
      'book',
      'book',
      'basis',
      'forgetCharts',
    ]);
  });

  it('gives every question its own answer, in whatever order they come', async () => {
    const { worker, engine } = started();
    await engine.load({ kind: 'catalogue' }, catalogue());
    worker.isSlow = true;
    const asked = Promise.all([engine.book('OL4W'), engine.book('OL5W'), engine.basis()]);
    worker.answerAll();
    const [first, second, basis] = await asked;
    expect([first!.book.key, second!.book.key, basis.books]).toEqual(['OL4W', 'OL5W', 0]);
  });

  it('passes on an error of one question, and goes on', async () => {
    const { engine, worker } = started();
    // Such as a key that is no text.
    await expect(engine.book(null as unknown as string)).rejects.toThrow();
    expect(await engine.book('OL1W')).toBeNull();
    expect(worker.terminate).not.toHaveBeenCalled();
  });

  it('passes on that a question cannot be sent', async () => {
    const { worker, engine } = started();
    worker.postMessage = () => {
      throw new DOMException('cannot be cloned', 'DataCloneError');
    };
    await expect(engine.dates()).rejects.toThrow('cannot be cloned');
  });

  it.each<[string, (worker: FakeWorker) => void, string]>([
    ['crashes', (worker) => worker.onerror?.({ message: 'out of memory' } as ErrorEvent), 'memory'],
    ['cannot be loaded', (worker) => worker.onerror?.({} as ErrorEvent), 'could not be loaded'],
    ['sends what cannot be read', (worker) => worker.onmessageerror?.(), 'could not be read'],
  ])('ends when the worker %s: nothing waits for ever', async (_, fail, message) => {
    const onCrash = vi.fn();
    const { worker, engine } = started(onCrash);
    worker.isSlow = true;
    const [one, other] = [engine.dates(), engine.basis()];
    fail(worker);
    await expect(one).rejects.toThrow(message);
    await expect(other).rejects.toThrow(message);
    await expect(engine.dates()).rejects.toThrow(message);
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    // Once, however many errors follow.
    fail(worker);
    expect(onCrash).toHaveBeenCalledTimes(1);
  });

  it('says that no worker could be made, but not before the engine is in the caller’s hands', async () => {
    const onCrash = vi.fn();
    const engine = createDiscoverEngine({
      onCrash,
      createWorker: () => {
        throw new Error('not allowed');
      },
    });
    expect(onCrash).not.toHaveBeenCalled();
    await expect(engine.dates()).rejects.toThrow('not allowed');
    expect(onCrash).toHaveBeenCalledTimes(1);
  });

  it('ends the worker when it is closed, which is no crash', async () => {
    const onCrash = vi.fn();
    const { worker, engine } = started(onCrash);
    worker.isSlow = true;
    const waiting = engine.dates();
    engine.close();
    engine.close();
    await expect(waiting).rejects.toThrow('was closed');
    await expect(engine.basis()).rejects.toThrow('was closed');
    expect(worker.terminate).toHaveBeenCalledTimes(1);
    expect(onCrash).not.toHaveBeenCalled();
    // An answer that was on its way.
    worker.answerAll();
  });

  it('works without workers', async () => {
    const engine = createDiscoverEngine();
    expect(await engine.load({ kind: 'catalogue' }, catalogue())).toBe(true);
    await engine.setReader(readerWith([]));
    expect((await engine.shelf('foryou', ALL, 5)).books).toHaveLength(5);
    engine.close();
    await expect(engine.dates()).rejects.toThrow('was closed');
  });
});
