// Keyboard shortcut matching and scoping (plans/phase-2.md, contract 10). Pure functions; the
// provider in shortcuts-provider.tsx wires them to the document.
//
// Key specs: `"/"`, `"n"`, `"?"`, `"Escape"`, `"Mod+Enter"`, `"Alt+1"`, `"Shift+Delete"`.
// Modifiers: `Mod` (Cmd on macOS, Ctrl elsewhere), `Ctrl`, `Alt`, `Shift`, `Meta`. A spec without
// a modifier requires that modifier to be up (so `n` does not fire on Ctrl+N). Shift is only
// compared for letters and special keys: a symbol such as `?` or `/` already encodes it (the
// layout decides whether it needs Shift).

export type ShortcutScope =
  /** Page-level shortcuts: ignored while typing in a field and while a modal is open. */
  | 'global'
  /**
   * Shortcuts that also work while typing (a modifier chord such as `Mod+Enter` to save a form).
   * Still ignored while a modal is open.
   */
  | 'editable';

export interface ParsedShortcut {
  key: string;
  ctrl: boolean;
  meta: boolean;
  alt: boolean;
  shift: boolean;
}

export function isMacPlatform(nav: Pick<Navigator, 'platform' | 'userAgent'> = navigator): boolean {
  return /Mac|iPhone|iPad|iPod/i.test(nav.platform || nav.userAgent);
}

export function parseShortcut(spec: string, isMac: boolean): ParsedShortcut {
  const parts = spec.split('+');
  const key = parts.pop();
  if (!key) throw new Error(`Invalid shortcut ${spec}`);
  const out: ParsedShortcut = {
    key: key.toLowerCase(),
    ctrl: false,
    meta: false,
    alt: false,
    shift: false,
  };
  for (const modifier of parts) {
    switch (modifier.toLowerCase()) {
      case 'mod':
        if (isMac) out.meta = true;
        else out.ctrl = true;
        break;
      case 'ctrl':
        out.ctrl = true;
        break;
      case 'meta':
        out.meta = true;
        break;
      case 'alt':
        out.alt = true;
        break;
      case 'shift':
        out.shift = true;
        break;
      default:
        throw new Error(`Unknown modifier ${modifier} in shortcut ${spec}`);
    }
  }
  return out;
}

type KeyEventLike = Pick<KeyboardEvent, 'key' | 'ctrlKey' | 'metaKey' | 'altKey' | 'shiftKey'>;

const isLetterOrNamed = (key: string) => key.length > 1 || /\p{L}/u.test(key);

export function matchesShortcut(shortcut: ParsedShortcut, event: KeyEventLike): boolean {
  if (event.key.toLowerCase() !== shortcut.key) return false;
  if (event.ctrlKey !== shortcut.ctrl) return false;
  if (event.metaKey !== shortcut.meta) return false;
  if (event.altKey !== shortcut.alt) return false;
  if (isLetterOrNamed(shortcut.key) && event.shiftKey !== shortcut.shift) return false;
  return true;
}

/** True when the event comes from a place where the user is typing. */
export function isEditableTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  // jsdom has no `isContentEditable`, so look at the attribute on the element or an ancestor.
  const editableAncestor = target.closest('[contenteditable]');
  if (editableAncestor && editableAncestor.getAttribute('contenteditable') !== 'false') return true;
  return target.closest('input, textarea, select') !== null;
}

/**
 * True while a modal dialog, drawer, menu or popover is open: MUI marks modals `aria-modal` and
 * gives every open Modal the `MuiModal-root` class (closed, kept-mounted ones get `MuiModal-hidden`).
 * The non-modal desktop side panel is a dialog too (contract 10), so it marks itself with
 * `data-side-panel-open` while open.
 */
export function isModalOpen(doc: Document = document): boolean {
  return (
    doc.querySelector(
      '[aria-modal="true"], .MuiModal-root:not(.MuiModal-hidden), [data-side-panel-open]',
    ) !== null
  );
}

/**
 * Whether a registration with `scope` may react to `event`. Escape is exempt from both rules: it
 * is how people leave a field or a dialog. (MUI dialogs stop their own Escape before it gets here.)
 */
export function shortcutAllowed(
  scope: ShortcutScope,
  event: Pick<KeyboardEvent, 'key' | 'target' | 'isComposing'>,
  modalOpen: boolean,
): boolean {
  if (event.isComposing) return false;
  if (event.key === 'Escape') return true;
  if (modalOpen) return false;
  if (scope === 'global' && isEditableTarget(event.target)) return false;
  return true;
}

const KEY_LABELS: Record<string, string> = {
  escape: 'Esc',
  arrowup: '↑',
  arrowdown: '↓',
  arrowleft: '←',
  arrowright: '→',
};

/** Human label for a key spec, e.g. `Mod+Enter` -> `Ctrl+Enter` / `⌘+Enter`. */
export function formatShortcut(spec: string, isMac: boolean): string {
  const parsed = parseShortcut(spec, isMac);
  const parts: string[] = [];
  if (parsed.ctrl) parts.push('Ctrl');
  if (parsed.alt) parts.push(isMac ? '⌥' : 'Alt');
  if (parsed.shift && isLetterOrNamed(parsed.key)) parts.push(isMac ? '⇧' : 'Shift');
  if (parsed.meta) parts.push(isMac ? '⌘' : 'Meta');
  parts.push(
    KEY_LABELS[parsed.key] ??
      (parsed.key.length === 1 ? parsed.key.toUpperCase() : spec.split('+').pop()!),
  );
  return parts.join('+');
}
