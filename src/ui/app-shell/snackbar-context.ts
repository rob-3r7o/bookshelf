// Snackbar notifier hook (provider: snackbar-provider.tsx).
import { createContext, useContext } from 'react';

export interface SnackbarAction {
  label: string;
  onClick: () => void;
}

export interface SnackbarOptions {
  /** Optional action button, e.g. "Undo". */
  action?: SnackbarAction;
  /** Another one, before it: a message that asks. */
  secondAction?: SnackbarAction;
  /** Milliseconds before it closes by itself (default 5000). */
  durationMs?: number;
}

export interface NotifyOptions extends SnackbarOptions {
  /**
   * Dismiss the message on screen and show this one at once (Dart `removeCurrentSnackBar` before
   * `showSnackBar`), e.g. a validation message that must not wait behind the previous one. Messages
   * already queued still follow it. Default false: the message queues behind the current one.
   */
  replace?: boolean;
}

export interface Notifier {
  /**
   * Shows the message now, or after the ones queued before it (or at once with `replace`). Returns
   * what takes it back.
   */
  notify: (message: string, options?: NotifyOptions) => () => void;
}

export const SnackbarContext = createContext<Notifier | null>(null);

export function useSnackbar(): Notifier {
  const notifier = useContext(SnackbarContext);
  if (!notifier) throw new Error('useSnackbar() outside <SnackbarProvider>');
  return notifier;
}
