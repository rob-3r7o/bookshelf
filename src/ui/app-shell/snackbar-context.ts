// Snackbar notifier hook (provider: snackbar-provider.tsx).
import { createContext, useContext } from 'react';

export interface SnackbarOptions {
  /** Optional action button, e.g. "Undo". */
  action?: { label: string; onClick: () => void };
  /** Milliseconds before it closes by itself (default 5000). */
  durationMs?: number;
}

export interface Notifier {
  /** Shows the message now, or after the ones queued before it. */
  notify: (message: string, options?: SnackbarOptions) => void;
}

export const SnackbarContext = createContext<Notifier | null>(null);

export function useSnackbar(): Notifier {
  const notifier = useContext(SnackbarContext);
  if (!notifier) throw new Error('useSnackbar() outside <SnackbarProvider>');
  return notifier;
}
