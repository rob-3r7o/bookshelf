// The Web Locks that the app uses, for a Node without them (before 24). The app itself does not open
// the library in a browser that lacks them (src/database/db-client.ts).
interface Waiting {
  mode: LockMode;
  start: () => void;
}

export function webLocks(): Pick<LockManager, 'request'> {
  const held = new Map<string, LockMode[]>();
  const queues = new Map<string, Waiting[]>();
  const isFree = (name: string, mode: LockMode) => {
    const now = held.get(name) ?? [];
    return now.length === 0 || (mode === 'shared' && now.every((m) => m === 'shared'));
  };
  const next = (name: string) => {
    const queue = queues.get(name) ?? [];
    while (queue[0] && isFree(name, queue[0].mode)) queue.shift()!.start();
  };
  const request = (
    name: string,
    second: LockOptions | LockGrantedCallback<unknown>,
    third?: LockGrantedCallback<unknown>,
  ) =>
    new Promise<unknown>((resolve, reject) => {
      const options = typeof second === 'function' ? {} : second;
      const fn = typeof second === 'function' ? second : third!;
      const { mode = 'exclusive', ifAvailable, signal } = options;
      if (signal) {
        reject(new Error('Not made for tests with a signal'));
        return;
      }
      const queue = queues.get(name) ?? [];
      queues.set(name, queue);
      const call = (lock: Lock | null) => Promise.resolve().then(() => fn(lock));
      if (ifAvailable && (queue.length > 0 || !isFree(name, mode))) {
        void call(null).then(resolve, reject);
        return;
      }
      queue.push({
        mode,
        start: () => {
          held.set(name, [...(held.get(name) ?? []), mode]);
          void call({ name, mode })
            .finally(() => {
              const now = held.get(name)!;
              now.splice(now.indexOf(mode), 1);
              next(name);
            })
            .then(resolve, reject);
        },
      });
      next(name);
    });
  return { request };
}
