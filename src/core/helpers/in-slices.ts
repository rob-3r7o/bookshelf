// Long work written as a generator that yields between steps: run at once, or in slices that let
// the page paint and react in between. No Dart equivalent.

export function runAtOnce<T>(steps: Generator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** A new task at once. Not a timer: hidden tabs run those only once a second, or a minute. */
function nextTask(): Promise<void> {
  return new Promise((resolve) => {
    const { port1, port2 } = new MessageChannel();
    port1.onmessage = () => {
      port1.close();
      resolve();
    };
    port2.postMessage(null);
  });
}

/** Gives the main thread back whenever a slice has lasted `sliceMs`. */
export async function runInSlices<T>(steps: Generator<void, T>, sliceMs = 30): Promise<T> {
  let started = performance.now();
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    if (performance.now() - started >= sliceMs) {
      await nextTask();
      started = performance.now();
    }
  }
}
