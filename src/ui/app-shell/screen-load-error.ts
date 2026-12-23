/** A screen's code could not be fetched. */
export class ScreenLoadError extends Error {
  override name = 'ScreenLoadError';
}

/** Marks a failed `import()` of a screen, so that the error screen can offer to load it again. */
export async function loadScreen<T>(load: () => Promise<T>): Promise<T> {
  try {
    return await load();
  } catch (cause) {
    throw new ScreenLoadError('A screen could not be loaded', { cause });
  }
}
