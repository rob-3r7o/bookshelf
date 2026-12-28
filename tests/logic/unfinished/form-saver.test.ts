// When the snapshots of a form are written: soon after a change, one after the other, never after
// the form has ended, and never over a newer one (plans/phase-11.md decision 8).
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createFormSaver, SAVE_DELAY_MS } from '../../../src/logic/unfinished/form-saver';
import type { FormRecord } from '../../../src/resources/form-storage';
import { MemoryFormStorage } from '../../helpers/form-storage';

const COVER = new Uint8Array([1, 2, 3]);

/** A form whose state is one text and perhaps a cover; `text: null` is nothing to lose. */
function form(storage: MemoryFormStorage, token = 'a', openedAt = 1000, isStored = false) {
  const state = { text: null as string | null, cover: null as Uint8Array | null, key: 'k1' };
  const record = () =>
    ({
      token,
      openedAt,
      texts: { tag: state.text },
      cover: { kind: state.cover ? 'set' : 'keep', key: state.cover ? state.key : null },
    }) as unknown as FormRecord;
  const take = vi.fn(() =>
    Promise.resolve(state.text === null ? null : { record: record(), cover: state.cover }),
  );
  const saver = createFormSaver({ storage, form: { token, openedAt }, take, isStored });
  const type = (text: string | null) => {
    state.text = text;
    saver.changed();
  };
  return { saver, type, state, take };
}
const soon = () => vi.advanceTimersByTimeAsync(SAVE_DELAY_MS);
/** A write that waits until it is let go, or made to fail. */
function hold(storage: MemoryFormStorage) {
  let release!: () => void;
  let fail!: (error: Error) => void;
  const held = new Promise<void>((resolve, reject) => {
    release = resolve;
    fail = reject;
  });
  storage.beforeWrite = () => {
    storage.beforeWrite = () => undefined;
    return held;
  };
  return { release, fail };
}

let storage: MemoryFormStorage;
const text = () => storage.form?.texts.tag;
beforeEach(() => {
  vi.useFakeTimers({ now: 1_000_000 });
  vi.spyOn(console, 'warn').mockImplementation(() => undefined);
  storage = new MemoryFormStorage();
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

describe('the snapshots of a form', () => {
  it('are written a second after a change, also while the reader goes on typing', async () => {
    const { type, take } = form(storage);
    type('a');
    await vi.advanceTimersByTimeAsync(SAVE_DELAY_MS - 1);
    type('ab');
    expect(take).not.toHaveBeenCalled(); // typing costs nothing but a timer
    await vi.advanceTimersByTimeAsync(1);
    expect(text()).toBe('ab');
    type('abc');
    await soon();
    expect(text()).toBe('abc');
    expect(take).toHaveBeenCalledTimes(2);
  });

  it('are written at once when asked, and only when something is new', async () => {
    const { type, saver, take } = form(storage);
    await saver.flush();
    expect(take).not.toHaveBeenCalled();
    type('a');
    await saver.flush();
    expect(text()).toBe('a');
    await saver.flush();
    await soon();
    expect(take).toHaveBeenCalledTimes(1);
  });

  it('are written one after the other, and the last state wins', async () => {
    const { type, saver } = form(storage);
    const { release } = hold(storage);
    type('old');
    void saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    type('new');
    const done = saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    expect(storage.stored).toBeNull();
    release();
    await done;
    expect(text()).toBe('new');
  });

  it('go away when there is nothing left to lose', async () => {
    const { type } = form(storage);
    type('a');
    await soon();
    type(null);
    await soon();
    expect(storage.stored).toBeNull();
  });

  it('leave the last whole one when a write fails, and the next change tries again', async () => {
    const { type } = form(storage);
    type('whole');
    await soon();
    storage.beforeWrite = () => {
      throw new Error('full');
    };
    type('lost');
    await soon();
    await soon();
    expect(text()).toBe('whole');
    storage.beforeWrite = () => undefined;
    type('again');
    await soon();
    expect(text()).toBe('again');
  });

  it('write the bytes of a cover only when they changed', async () => {
    const { type, state } = form(storage);
    state.cover = COVER;
    type('a');
    await soon();
    type('b');
    await soon();
    expect(storage.coverWrites).toBe(1);
    state.cover = new Uint8Array([4]);
    state.key = 'k2';
    type('c');
    await soon();
    expect(storage.coverWrites).toBe(2);
    // Something else took it away: it is whole again after the next change.
    storage.all = [];
    type('d');
    await soon();
    expect(storage.stored).toMatchObject({ cover: { key: 'k2' } });
  });
});

describe('the end of a form', () => {
  it('removes its snapshot, and nothing is written afterwards', async () => {
    const { type, saver } = form(storage);
    type('a');
    await soon();
    type('b');
    await saver.end();
    expect(storage.stored).toBeNull();
    type('c');
    await saver.flush();
    await soon();
    expect(storage.stored).toBeNull();
  });

  it('also removes what a write under way was about to store', async () => {
    const { type, saver } = form(storage);
    const { release } = hold(storage);
    type('a');
    void saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    const ended = saver.end();
    release();
    await ended;
    expect(storage.stored).toBeNull();
  });

  it('removes the snapshot it was continued from, before it wrote one', async () => {
    const before = form(storage, 'a', 1000);
    before.type('a');
    await soon();
    await form(storage, 'a', 2000, true).saver.end();
    expect(storage.stored).toBeNull();
  });
});

describe('what waits for the form to be on the disk', () => {
  it('is told after the write that has it, and not by one that fails or was under way', async () => {
    const { type, saver } = form(storage);
    const { release } = hold(storage);
    type('before');
    void saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    storage.beforeWrite = () => {
      throw new Error('full');
    };
    const done = vi.fn();
    type('with it');
    saver.onceKept(done);
    storage.beforeWrite = () => undefined;
    const second = hold(storage);
    release();
    await vi.advanceTimersByTimeAsync(0);
    expect(text()).toBe('before');
    expect(done).not.toHaveBeenCalled();
    second.fail(new Error('full'));
    await soon();
    expect(done).not.toHaveBeenCalled();
    type('again');
    await soon();
    expect(done.mock.calls).toEqual([[true]]);
    type('more');
    await soon();
    expect(done).toHaveBeenCalledTimes(1);
  });

  it('is told when the form has ended, not when there was nothing to write', async () => {
    const { saver, type } = form(storage);
    const done = vi.fn();
    saver.onceKept(done);
    await soon();
    expect(done).not.toHaveBeenCalled();
    const { fail } = hold(storage);
    type('a');
    void saver.flush();
    await vi.advanceTimersByTimeAsync(0);
    const ended = saver.end();
    fail(new Error('full'));
    await ended;
    expect(done.mock.calls).toEqual([[false]]);
  });

  it('is not told by a form that another window has continued', async () => {
    const here = form(storage, 'a', 1000);
    const there = form(storage, 'a', 2000);
    there.type('there');
    await soon();
    const done = vi.fn();
    here.type('here');
    here.saver.onceKept(done);
    await soon();
    expect(done).not.toHaveBeenCalled();
  });
});

describe('two forms', () => {
  it('do not touch each other', async () => {
    const older = form(storage, 'a', 1000);
    const newer = form(storage, 'b', 2000);
    const texts = () => storage.all.map((stored) => (stored.form as FormRecord).texts.tag).sort();
    older.type('older');
    newer.type('newer');
    await soon();
    older.type('older still');
    await soon();
    expect(texts()).toEqual(['newer', 'older still']);
    await older.saver.end();
    expect(texts()).toEqual(['newer']);
  });

  it('are one when another window has continued the first: the later one stays', async () => {
    const here = form(storage, 'a', 1000);
    here.type('here');
    await soon();
    const there = form(storage, 'a', 2000, true);
    there.type('there');
    await soon();
    here.type('here still');
    await soon();
    await here.saver.end();
    expect(text()).toBe('there');
  });

  it('a snapshot from a time to come stops nobody', async () => {
    const wrongClock = form(storage, 'b', 9_000_000);
    wrongClock.type('a');
    await soon();
    const now = form(storage, 'b', 1_000_000);
    now.type('b');
    await soon();
    expect(text()).toBe('b');
  });
});
