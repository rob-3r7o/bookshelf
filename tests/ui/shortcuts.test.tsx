// Contract 10: shortcut matching and scoping (inputs, dialogs, modifiers, macOS).
import { cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { useState } from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  formatShortcut,
  isEditableTarget,
  matchesShortcut,
  parseShortcut,
  shortcutAllowed,
} from '../../src/ui/app-shell/shortcuts';
import { useShortcut, useShortcutRegistry } from '../../src/ui/app-shell/shortcuts-context';
import { ShortcutsProvider } from '../../src/ui/app-shell/shortcuts-provider';
import { setViewportWidth } from './helpers/viewport';

afterEach(cleanup);

const key = (k: string, init: KeyboardEventInit = {}) => ({
  key: k,
  ctrlKey: false,
  metaKey: false,
  altKey: false,
  shiftKey: false,
  ...init,
});

describe('matching', () => {
  it('matches plain keys and rejects chords the spec does not name', () => {
    const n = parseShortcut('n', false);
    expect(matchesShortcut(n, key('n'))).toBe(true);
    expect(matchesShortcut(n, key('N', { shiftKey: true }))).toBe(false);
    expect(matchesShortcut(n, key('n', { ctrlKey: true }))).toBe(false);
    expect(matchesShortcut(n, key('n', { metaKey: true }))).toBe(false);
    expect(matchesShortcut(n, key('n', { altKey: true }))).toBe(false);
  });

  it('ignores Shift for symbols such as ? and /', () => {
    expect(matchesShortcut(parseShortcut('?', false), key('?', { shiftKey: true }))).toBe(true);
    expect(matchesShortcut(parseShortcut('?', false), key('?'))).toBe(true);
    expect(matchesShortcut(parseShortcut('/', false), key('/'))).toBe(true);
  });

  it('treats Mod as Ctrl, and as Cmd on macOS', () => {
    const win = parseShortcut('Mod+Enter', false);
    expect(matchesShortcut(win, key('Enter', { ctrlKey: true }))).toBe(true);
    expect(matchesShortcut(win, key('Enter', { metaKey: true }))).toBe(false);
    const mac = parseShortcut('Mod+Enter', true);
    expect(matchesShortcut(mac, key('Enter', { metaKey: true }))).toBe(true);
    expect(matchesShortcut(mac, key('Enter', { ctrlKey: true }))).toBe(false);
  });

  it('requires Shift when the spec has it', () => {
    const s = parseShortcut('Shift+Delete', false);
    expect(matchesShortcut(s, key('Delete', { shiftKey: true }))).toBe(true);
    expect(matchesShortcut(s, key('Delete'))).toBe(false);
  });

  it('rejects unknown modifiers and empty specs', () => {
    expect(() => parseShortcut('Hyper+n', false)).toThrow(/modifier/);
    expect(() => parseShortcut('', false)).toThrow();
  });

  it('formats labels per platform', () => {
    expect(formatShortcut('Mod+Enter', false)).toBe('Ctrl+Enter');
    expect(formatShortcut('Mod+Enter', true)).toBe('⌘+Enter');
    expect(formatShortcut('/', false)).toBe('/');
    expect(formatShortcut('Escape', false)).toBe('Esc');
  });
});

describe('scoping rules', () => {
  const targetOf = (html: string) => {
    const host = document.createElement('div');
    host.innerHTML = html;
    document.body.append(host);
    return host.firstElementChild!;
  };

  it('knows editable targets', () => {
    expect(isEditableTarget(targetOf('<input />'))).toBe(true);
    expect(isEditableTarget(targetOf('<textarea></textarea>'))).toBe(true);
    expect(isEditableTarget(targetOf('<select></select>'))).toBe(true);
    expect(
      isEditableTarget(
        targetOf('<div contenteditable="true"><b id="x">t</b></div>').querySelector('#x'),
      ),
    ).toBe(true);
    expect(isEditableTarget(targetOf('<div contenteditable="false"></div>'))).toBe(false);
    expect(isEditableTarget(targetOf('<button></button>'))).toBe(false);
    expect(isEditableTarget(null)).toBe(false);
  });

  it('blocks global shortcuts in fields and while a modal is open; Escape is exempt', () => {
    const input = targetOf('<input />');
    const button = targetOf('<button></button>');
    const ev = (k: string, target: Element) => ({ key: k, target, isComposing: false });
    expect(shortcutAllowed('global', ev('n', button), false)).toBe(true);
    expect(shortcutAllowed('global', ev('n', input), false)).toBe(false);
    expect(shortcutAllowed('global', ev('n', button), true)).toBe(false);
    expect(shortcutAllowed('global', ev('Escape', input), true)).toBe(true);
    expect(shortcutAllowed('editable', ev('Enter', input), false)).toBe(true);
    expect(shortcutAllowed('editable', ev('Enter', input), true)).toBe(false);
    expect(shortcutAllowed('global', { key: 'n', target: button, isComposing: true }, false)).toBe(
      false,
    );
  });
});

function Harness({ onN, onSave }: { onN: () => void; onSave: () => void }) {
  const [open, setOpen] = useState(false);
  useShortcut('n', onN, { description: 'add_book' });
  useShortcut('Mod+Enter', onSave, { scope: 'editable' });
  return (
    <div>
      <input aria-label="field" />
      <button onClick={() => setOpen(true)}>open</button>
      {open ? <div role="dialog" aria-modal="true" data-testid="modal" /> : null}
    </div>
  );
}

describe('provider', () => {
  const setup = (isMac = false) => {
    setViewportWidth(1000);
    const onN = vi.fn();
    const onSave = vi.fn();
    render(
      <ShortcutsProvider isMac={isMac}>
        <Harness onN={onN} onSave={onSave} />
      </ShortcutsProvider>,
    );
    return { onN, onSave };
  };

  it('fires on the page and prevents the browser default', () => {
    const { onN } = setup();
    const notPrevented = fireEvent.keyDown(document.body, { key: 'n' });
    expect(onN).toHaveBeenCalledTimes(1);
    expect(notPrevented).toBe(false);
  });

  it('ignores keys typed in a field but lets modifier chords through', () => {
    const { onN, onSave } = setup();
    const field = screen.getByLabelText('field');
    fireEvent.keyDown(field, { key: 'n' });
    expect(onN).not.toHaveBeenCalled();
    fireEvent.keyDown(field, { key: 'Enter', ctrlKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('ignores everything while a modal is open', () => {
    const { onN, onSave } = setup();
    fireEvent.click(screen.getByText('open'));
    expect(screen.getByTestId('modal')).toBeTruthy();
    fireEvent.keyDown(document.body, { key: 'n' });
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
    expect(onN).not.toHaveBeenCalled();
    expect(onSave).not.toHaveBeenCalled();
  });

  it('uses Cmd instead of Ctrl on macOS', () => {
    const { onSave } = setup(true);
    fireEvent.keyDown(document.body, { key: 'Enter', ctrlKey: true });
    expect(onSave).not.toHaveBeenCalled();
    fireEvent.keyDown(document.body, { key: 'Enter', metaKey: true });
    expect(onSave).toHaveBeenCalledTimes(1);
  });

  it('does not fire for Ctrl+N or repeated keys, and stops after unmount', () => {
    const { onN } = setup();
    fireEvent.keyDown(document.body, { key: 'n', ctrlKey: true });
    fireEvent.keyDown(document.body, { key: 'n', repeat: true });
    expect(onN).not.toHaveBeenCalled();
    cleanup();
    fireEvent.keyDown(document.body, { key: 'n' });
    expect(onN).not.toHaveBeenCalled();
  });

  it('lists described shortcuts in the help dialog', () => {
    setViewportWidth(1000);
    function HelpButton() {
      const { openHelp } = useShortcutRegistry();
      return <button onClick={openHelp}>help</button>;
    }
    render(
      <ShortcutsProvider>
        <Harness onN={() => undefined} onSave={() => undefined} />
        <HelpButton />
      </ShortcutsProvider>,
    );
    expect(screen.queryByTestId('shortcut-help')).toBeNull();
    fireEvent.click(screen.getByText('help'));
    const dialog = screen.getByTestId('shortcut-help');
    expect(within(dialog).getByText('Add book')).toBeTruthy();
    expect(within(dialog).getByText('N')).toBeTruthy();
    // Shortcuts without a description (the Ctrl+Enter chord) are not listed.
    expect(within(dialog).queryByText('Ctrl+Enter')).toBeNull();
  });
});
