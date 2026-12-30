// What the reader is writing at this moment: a form or a dialog that is open. Syncing changes no book
// under it (plans/sync/automatic.md). No Dart counterpart.
let open = 0;
const listeners = new Set<() => void>();
const tell = () => [...listeners].forEach((listener) => listener());

export const isEditing = (): boolean => open > 0;

/** Returns what says that it is closed. */
export function openEditor(): () => void {
  let closed = false;
  open++;
  tell();
  return () => {
    if (closed) return;
    closed = true;
    open--;
    tell();
  };
}

/** Whenever one is opened or closed; returns what ends that. */
export function watchEditors(listener: () => void): () => void {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

/** Resolves when none is open, or with the `signal`. */
export function editorsClosed(signal?: AbortSignal): Promise<void> {
  return new Promise((resolve) => {
    const look = () => {
      if (isEditing() && !signal?.aborted) return;
      stop();
      signal?.removeEventListener('abort', look);
      resolve();
    };
    const stop = watchEditors(look);
    signal?.addEventListener('abort', look);
    look();
  });
}
