/** A screen's code could not be fetched. */
export class ScreenLoadError extends Error {
  override name = 'ScreenLoadError';
}

/** The same for a dialog. `lazy` remembers the failure: only loading the page again helps. */
export class DialogLoadError extends ScreenLoadError {
  override name = 'DialogLoadError';
}

/** Marks a failed `import()` of a screen, so that the error screen can offer to load it again. */
export async function loadScreen<T>(load: () => Promise<T>, Failure = ScreenLoadError): Promise<T> {
  try {
    return await load();
  } catch (cause) {
    throw new Failure('A screen could not be loaded', { cause });
  }
}
