import { describe, expect, it, vi } from 'vitest';
import { ConnectivityResult, ConnectivityService } from '../../src/resources/connectivity-service';

function setup(onLine = true) {
  const nav = { onLine };
  const target = new EventTarget();
  const service = new ConnectivityService({ navigator: nav, target });
  const go = (online: boolean) => {
    nav.onLine = online;
    target.dispatchEvent(new Event(online ? 'online' : 'offline'));
  };
  return { nav, target, service, go };
}

describe('ConnectivityService', () => {
  it('reports the current state from navigator.onLine', () => {
    const on = setup(true);
    expect(on.service.isOnline).toBe(true);
    expect(on.service.current).toEqual([ConnectivityResult.other]);
    const off = setup(false);
    expect(off.service.isOnline).toBe(false);
    expect(off.service.current).toEqual([ConnectivityResult.none]);
    off.nav.onLine = true;
    expect(off.service.isOnline).toBe(true);
  });

  it('emits a list per change and nothing for the initial state', () => {
    const { service, go } = setup(true);
    const events: ConnectivityResult[][] = [];
    service.subscribe((e) => events.push(e));
    expect(events).toEqual([]);
    go(false);
    go(true);
    expect(events).toEqual([['none'], ['other']]);
  });

  it('does not repeat an unchanged state', () => {
    const { service, go } = setup(true);
    const events: ConnectivityResult[][] = [];
    service.subscribe((e) => events.push(e));
    go(true);
    go(false);
    go(false);
    expect(events).toEqual([['none']]);
  });

  it('broadcasts to every subscriber; unsubscribe stops one of them', () => {
    const { service, go } = setup(true);
    const a = vi.fn();
    const b = vi.fn();
    const unsubA = service.subscribe(a);
    service.subscribe(b);
    go(false);
    unsubA();
    go(true);
    expect(a).toHaveBeenCalledTimes(1);
    expect(b).toHaveBeenCalledTimes(2);
  });

  it('subscribing the same function twice gives two subscriptions', () => {
    const { service, go } = setup(true);
    const fn = vi.fn();
    const u1 = service.subscribe(fn);
    service.subscribe(fn);
    go(false);
    expect(fn).toHaveBeenCalledTimes(2);
    u1();
    go(true);
    expect(fn).toHaveBeenCalledTimes(3);
  });

  it('unsubscribe is idempotent', () => {
    const { service, go } = setup(true);
    const fn = vi.fn();
    const other = vi.fn();
    const unsub = service.subscribe(fn);
    service.subscribe(other);
    unsub();
    unsub();
    go(false);
    expect(fn).not.toHaveBeenCalled();
    expect(other).toHaveBeenCalledTimes(1);
  });

  it('adds browser listeners on the first subscriber and removes them with the last', () => {
    const { target, service } = setup(true);
    const add = vi.spyOn(target, 'addEventListener');
    const remove = vi.spyOn(target, 'removeEventListener');
    expect(add).not.toHaveBeenCalled();
    const u1 = service.subscribe(() => {});
    const u2 = service.subscribe(() => {});
    expect(add.mock.calls.map((c) => c[0]).sort()).toEqual(['offline', 'online']);
    u1();
    expect(remove).not.toHaveBeenCalled();
    u2();
    expect(remove.mock.calls.map((c) => c[0]).sort()).toEqual(['offline', 'online']);
  });

  it('after the last unsubscribe a new subscriber starts from the then-current state', () => {
    const { nav, service, go } = setup(true);
    const first = vi.fn();
    service.subscribe(first)();
    nav.onLine = false; // changed while nobody listened
    const events: ConnectivityResult[][] = [];
    service.subscribe((e) => events.push(e));
    go(false); // no change relative to what the new subscriber saw
    go(true);
    expect(events).toEqual([['other']]);
    expect(first).not.toHaveBeenCalled();
  });

  it('a listener that unsubscribes itself during an event does not break the others', () => {
    const { service, go } = setup(true);
    const other = vi.fn();
    const unsub = service.subscribe(() => unsub());
    service.subscribe(other);
    go(false);
    expect(other).toHaveBeenCalledTimes(1);
  });

  it('defaults to the global navigator and event target', () => {
    const target = new EventTarget();
    vi.stubGlobal('navigator', { onLine: false });
    try {
      const svc = new ConnectivityService({ target });
      expect(svc.isOnline).toBe(false);
    } finally {
      vi.unstubAllGlobals();
    }
  });
});
