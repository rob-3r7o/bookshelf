// IndexedDB in memory, as much of it as `bookshelf-temp` needs: versions and their upgrade, connections
// that stand in the way of one, transactions that end when nothing is asked any more. The real one runs
// in the browser tests (e2e/phase-11).
interface StoreData {
  keyPath: string | null;
  records: Map<string, unknown>;
}
interface Database {
  version: number;
  stores: Map<string, StoreData>;
  connections: Set<Connection>;
}
type Handler = (() => void) | null;

class Request {
  result: unknown;
  error: Error | null = null;
  onsuccess: Handler = null;
  onerror: Handler = null;
  onupgradeneeded: Handler = null;
  onblocked: Handler = null;
}

class Transaction {
  error: Error | null = null;
  oncomplete: Handler = null;
  onabort: Handler = null;
  private open = 0;
  private hasEnded = false;
  private readonly undo: (() => void)[] = [];
  constructor(
    private readonly data: Map<string, StoreData>,
    private readonly idb: MemoryIndexedDB,
  ) {
    setTimeout(() => this.settle());
  }

  objectStore(name: string) {
    const store = this.data.get(name);
    if (!store) throw new DOMException('No such store', 'NotFoundError');
    const write = (change: () => void) => {
      const before = new Map(store.records);
      this.undo.unshift(() => (store.records = before));
      change();
    };
    return {
      get: (key: string) => this.ask(() => store.records.get(key)),
      getAll: () => this.ask(() => [...store.records.values()]),
      getAllKeys: () => this.ask(() => [...store.records.keys()]),
      put: (value: Record<string, unknown>, key?: string) =>
        this.ask(() => {
          if (this.idb.isFull) throw new DOMException('Full', 'QuotaExceededError');
          const name = store.keyPath === null ? key! : String(value[store.keyPath]);
          write(() => store.records.set(name, value));
        }),
      delete: (key: string) => this.ask(() => write(() => store.records.delete(key))),
      clear: () => this.ask(() => write(() => store.records.clear())),
    };
  }

  abort() {
    this.end(this.error ?? new DOMException('Aborted', 'AbortError'));
  }

  private ask(run: () => unknown): Request {
    const request = new Request();
    this.open++;
    this.idb.later(this.idb.isStuck, () => {
      this.open--;
      if (this.hasEnded) return;
      try {
        request.result = run();
      } catch (error) {
        request.error = error as Error;
        this.end(request.error);
        return request.onerror?.();
      }
      request.onsuccess?.();
      setTimeout(() => this.settle());
    });
    return request;
  }
  private settle() {
    if (this.open > 0 || this.hasEnded) return;
    this.hasEnded = true;
    this.oncomplete?.();
  }
  private end(error: Error) {
    if (this.hasEnded) throw new DOMException('Over', 'InvalidStateError');
    this.hasEnded = true;
    this.error = error;
    for (const undo of this.undo) undo();
    this.onabort?.();
  }
}

class Connection {
  onversionchange: Handler = null;
  onclose: Handler = null;
  constructor(
    private readonly database: Database,
    private readonly idb: MemoryIndexedDB,
  ) {
    database.connections.add(this);
  }
  get objectStoreNames() {
    return { contains: (name: string) => this.database.stores.has(name) };
  }
  createObjectStore(name: string, options?: { keyPath: string }) {
    this.database.stores.set(name, { keyPath: options?.keyPath ?? null, records: new Map() });
  }
  transaction(name: string) {
    if (!this.database.connections.has(this)) throw new DOMException('Closed', 'InvalidStateError');
    if (!this.database.stores.has(name)) throw new DOMException('No such store', 'NotFoundError');
    return new Transaction(this.database.stores, this.idb);
  }
  close() {
    this.database.connections.delete(this);
  }
}

export class MemoryIndexedDB {
  readonly databases = new Map<string, Database>();
  isFull = false;
  /** Does not answer when it is opened, as Safari has been seen to do, until `goOn`. */
  isDead = false;
  /** Opens, but then does nothing that it is asked, until `goOn`. */
  isStuck = false;
  waiting: (() => void)[] = [];

  later(waits: boolean, run: () => void) {
    if (waits) this.waiting.push(run);
    else setTimeout(run);
  }
  goOn() {
    this.isDead = this.isStuck = false;
    for (const run of this.waiting.splice(0)) setTimeout(run);
  }

  open(name: string, version: number): Request {
    const request = new Request();
    this.later(this.isDead, () => {
      const database = this.databases.get(name) ?? {
        version: 0,
        stores: new Map(),
        connections: new Set<Connection>(),
      };
      this.databases.set(name, database);
      if (version < database.version) {
        request.error = new DOMException('Newer', 'VersionError');
        return request.onerror?.();
      }
      if (version > database.version) {
        for (const other of [...database.connections]) other.onversionchange?.();
        if (database.connections.size > 0) return request.onblocked?.();
        database.version = version;
        request.result = new Connection(database, this);
        request.onupgradeneeded?.();
      } else request.result = new Connection(database, this);
      request.onsuccess?.();
    });
    return request;
  }

  /** Name, version and stores of every database. */
  get layout() {
    return [...this.databases].map(([name, { version, stores }]) => ({
      name,
      version,
      stores: Object.fromEntries([...stores].map(([store, { keyPath }]) => [store, keyPath])),
    }));
  }
  records(name: string, store: string): unknown[] {
    return [...(this.databases.get(name)?.stores.get(store)?.records.values() ?? [])];
  }
}
