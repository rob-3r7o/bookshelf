// Port of lib/resources/connectivity_service.dart
//
// Dart wraps connectivity_plus' `onConnectivityChanged` in a broadcast `StreamController` of
// `List<ConnectivityResult>`. The browser only knows online/offline (`navigator.onLine` and the
// `online`/`offline` events), so a state is the list `['none']` (offline) or `['other']` (online,
// connectivity_plus' `other` for "connected, kind unknown"). Like `onConnectivityChanged`, nothing is
// emitted for the initial state, only for changes; read it with `current` / `isOnline`.
//
// Deviation: Dart subscribes in the constructor and never unsubscribes. Here the browser listeners
// are added when the first subscriber arrives and removed when the last one leaves, so an unused
// service holds nothing.

export const ConnectivityResult = { none: 'none', other: 'other' } as const;
export type ConnectivityResult = (typeof ConnectivityResult)[keyof typeof ConnectivityResult];

export type ConnectivityListener = (event: ConnectivityResult[]) => void;

export interface ConnectivityEnvironment {
  /** `navigator`-like: only `onLine` is read. */
  navigator?: { readonly onLine: boolean };
  /** `window`-like (`self` in workers): receives `online` / `offline`. */
  target?: EventTarget;
}

export class ConnectivityService {
  private readonly nav: { readonly onLine: boolean };
  private readonly target: EventTarget;
  private readonly listeners = new Set<ConnectivityListener>();
  private last: boolean | null = null;

  constructor(env: ConnectivityEnvironment = {}) {
    this.nav = env.navigator ?? globalThis.navigator;
    this.target = env.target ?? globalThis;
  }

  get isOnline(): boolean {
    return this.nav.onLine;
  }

  get current(): ConnectivityResult[] {
    return toResult(this.isOnline);
  }

  /** Dart `connectivityStream.stream.listen`. Returns the unsubscribe function. */
  subscribe(listener: ConnectivityListener): () => void {
    // A fresh wrapper per call so subscribing the same function twice gives two subscriptions.
    const entry: ConnectivityListener = (e) => listener(e);
    if (this.listeners.size === 0) this.attach();
    this.listeners.add(entry);
    let active = true;
    return () => {
      if (!active) return;
      active = false;
      this.listeners.delete(entry);
      if (this.listeners.size === 0) this.detach();
    };
  }

  private attach(): void {
    this.last = this.isOnline;
    this.target.addEventListener('online', this.onOnline);
    this.target.addEventListener('offline', this.onOffline);
  }

  private detach(): void {
    this.target.removeEventListener('online', this.onOnline);
    this.target.removeEventListener('offline', this.onOffline);
    this.last = null;
  }

  private readonly onOnline = (): void => this.emit(true);
  private readonly onOffline = (): void => this.emit(false);

  private emit(online: boolean): void {
    if (this.last === online) return;
    this.last = online;
    for (const l of [...this.listeners]) l(toResult(online));
  }
}

function toResult(online: boolean): ConnectivityResult[] {
  return [online ? ConnectivityResult.other : ConnectivityResult.none];
}
