// Long work written as a generator that yields between steps: run at once, or in slices that let
// the page paint and react in between. No Dart equivalent.

export function runAtOnce<T>(steps: Generator<void, T>): T {
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
  }
}

/** Gives the main thread back whenever a slice has lasted `sliceMs`. */
export async function runInSlices<T>(steps: Generator<void, T>, sliceMs = 30): Promise<T> {
  let started = performance.now();
  for (;;) {
    const step = steps.next();
    if (step.done) return step.value;
    if (performance.now() - started >= sliceMs) {
      await new Promise((resolve) => setTimeout(resolve, 0));
      started = performance.now();
    }
  }
}
