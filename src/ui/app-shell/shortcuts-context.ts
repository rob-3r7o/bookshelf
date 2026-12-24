// Registry and hook for keyboard shortcuts (provider: shortcuts-provider.tsx).
import { createContext, useContext, useLayoutEffect, useRef } from 'react';
import type { StringKey } from '../../core/i18n/en';
import type { ShortcutScope } from './shortcuts';

export interface ShortcutRegistration {
  /** One or several key specs (see shortcuts.ts). */
  keys: string | readonly string[];
  handler: (event: KeyboardEvent) => void;
  scope: ShortcutScope;
  /** String key of the help text; registrations without one are not listed in the help dialog. */
  description?: StringKey;
}

export interface ShortcutRegistry {
  /** Adds a registration; returns the function that removes it. The newest registration wins. */
  register: (registration: ShortcutRegistration) => () => void;
  /** Registrations that have a description, oldest first. */
  list: () => readonly ShortcutRegistration[];
  isMac: boolean;
  openHelp: () => void;
}

export const ShortcutsContext = createContext<ShortcutRegistry | null>(null);

export function useShortcutRegistry(): ShortcutRegistry {
  const registry = useContext(ShortcutsContext);
  if (!registry) throw new Error('useShortcut() outside <ShortcutsProvider>');
  return registry;
}

export interface UseShortcutOptions {
  scope?: ShortcutScope;
  description?: StringKey;
  /** False turns the shortcut off (e.g. while a selection is empty). Default true. */
  enabled?: boolean;
}

/**
 * Runs `handler` when the key (or one of the keys) is pressed, unless the event comes from a
 * text field or a modal is open (see `shortcutAllowed`). The handler always sees the latest
 * render's values; the browser default is prevented when a handler ran.
 */
export function useShortcut(
  keys: string | readonly string[],
  handler: (event: KeyboardEvent) => void,
  options: UseShortcutOptions = {},
): void {
  const registry = useShortcutRegistry();
  const handlerRef = useRef(handler);
  useLayoutEffect(() => {
    handlerRef.current = handler;
  });
  const { scope = 'global', description, enabled = true } = options;
  const keysId = typeof keys === 'string' ? keys : keys.join('\n');
  useLayoutEffect(() => {
    if (!enabled) return undefined;
    return registry.register({
      keys: keysId.split('\n'),
      handler: (event) => handlerRef.current(event),
      scope,
      description,
    });
  }, [registry, keysId, scope, description, enabled]);
}
