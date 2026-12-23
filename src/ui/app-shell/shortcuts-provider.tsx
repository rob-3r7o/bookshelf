// One keydown listener for the whole app; screens register shortcuts with `useShortcut`.
// Also owns the "?" help dialog.
import { useCallback, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import {
  isMacPlatform,
  isModalOpen,
  matchesShortcut,
  parseShortcut,
  shortcutAllowed,
} from './shortcuts';
import {
  ShortcutsContext,
  type ShortcutRegistration,
  type ShortcutRegistry,
} from './shortcuts-context';
import { ShortcutHelpDialog } from './shortcut-help-dialog';

export function ShortcutsProvider({
  children,
  isMac = isMacPlatform(),
}: {
  children: ReactNode;
  /** Override for tests; defaults to the browser's platform. */
  isMac?: boolean;
}) {
  const registrations = useRef<ShortcutRegistration[]>([]);
  const [helpOpen, setHelpOpen] = useState(false);

  const register = useCallback((registration: ShortcutRegistration) => {
    registrations.current.push(registration);
    return () => {
      registrations.current = registrations.current.filter((r) => r !== registration);
    };
  }, []);

  // With the page, not after it is painted: a key pressed at once counts too.
  useLayoutEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.repeat) return;
      const modalOpen = isModalOpen();
      // The newest registration wins, so a screen can shadow a global shortcut.
      for (let i = registrations.current.length - 1; i >= 0; i--) {
        const registration = registrations.current[i]!;
        const keys =
          typeof registration.keys === 'string' ? [registration.keys] : registration.keys;
        if (!keys.some((spec) => matchesShortcut(parseShortcut(spec, isMac), event))) continue;
        if (!shortcutAllowed(registration.scope, event, modalOpen)) continue;
        event.preventDefault();
        registration.handler(event);
        return;
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [isMac]);

  const openHelp = useCallback(() => setHelpOpen(true), []);
  const registry = useMemo<ShortcutRegistry>(
    () => ({
      register,
      list: () => registrations.current.filter((r) => r.description !== undefined),
      isMac,
      openHelp,
    }),
    [register, isMac, openHelp],
  );

  return (
    <ShortcutsContext.Provider value={registry}>
      {children}
      <ShortcutHelpDialog open={helpOpen} onClose={() => setHelpOpen(false)} registry={registry} />
    </ShortcutsContext.Provider>
  );
}
